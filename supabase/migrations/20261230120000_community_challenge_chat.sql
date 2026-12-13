-- Community C3: group chat of a challenge, system messages and reminder bookkeeping.
--   * Columns that remember what was already announced, so every message and push goes out once
--     even with several API instances (claims are UPDATE ... RETURNING).
--   * community_challenge_sync_chat: called when somebody joins a private challenge. Links an
--     existing group with exactly the creator and everyone invited, or creates "🏆 <title>" with the
--     creator as owner; later joiners are added. Leaving the challenge keeps the chat membership.
-- Additive only. Rollback: docs/community/rollback_community_challenge_chat.sql

ALTER TABLE public.community_challenges
  ADD COLUMN start_announced_at timestamptz,
  ADD COLUMN end_announced_at timestamptz,
  ADD COLUMN summary_on date;

ALTER TABLE public.community_challenge_participants
  ADD COLUMN goal_announced_at timestamptz,
  ADD COLUMN reminder_on date;

CREATE INDEX community_challenges_conversation_idx
  ON public.community_challenges (conversation_id)
  WHERE conversation_id IS NOT NULL;

CREATE FUNCTION public.community_challenge_sync_chat(input_challenge_id uuid, input_user_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  challenge public.community_challenges%ROWTYPE;
  member_ids uuid[];
  chat_id uuid;
  owner_id uuid;
  info jsonb;
BEGIN
  SELECT * INTO challenge FROM public.community_challenges WHERE id = input_challenge_id FOR UPDATE;
  IF challenge.id IS NULL OR challenge.kind <> 'private' OR challenge.cancelled_at IS NOT NULL
     OR challenge.creator_id IS NULL OR input_user_id = challenge.creator_id THEN
    RETURN challenge.conversation_id;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.community_challenge_participants
    WHERE challenge_id = challenge.id AND user_id = input_user_id AND status = 'joined'
  ) THEN
    RETURN challenge.conversation_id;
  END IF;

  info := jsonb_build_object(
    'challenge_id', challenge.id,
    'challenge_title', challenge.title,
    'metric', challenge.metric,
    'goal_type', challenge.goal_type,
    'target', challenge.target,
    'days', challenge.ends_on - challenge.starts_on + 1
  );
  chat_id := challenge.conversation_id;

  IF chat_id IS NULL THEN
    -- Everybody invited or taking part, the creator included.
    SELECT array_agg(participant.user_id ORDER BY participant.user_id) INTO member_ids
    FROM public.community_challenge_participants AS participant
    WHERE participant.challenge_id = challenge.id AND participant.status IN ('invited', 'joined');

    SELECT conversation.id INTO chat_id
    FROM public.conversation_members AS mine
    JOIN public.conversations AS conversation ON conversation.id = mine.conversation_id
    WHERE mine.user_id = challenge.creator_id
      AND mine.left_at IS NULL
      AND conversation.type = 'group'
      AND (
        SELECT array_agg(member.user_id ORDER BY member.user_id)
        FROM public.conversation_members AS member
        WHERE member.conversation_id = conversation.id AND member.left_at IS NULL
      ) = member_ids
    ORDER BY conversation.last_message_at DESC NULLS LAST
    LIMIT 1;

    IF chat_id IS NULL THEN
      BEGIN
        chat_id := public.community_create_group(
          challenge.creator_id, left('🏆 ' || btrim(challenge.title), 50), ARRAY[input_user_id]
        );
      EXCEPTION WHEN OTHERS THEN
        -- Creator suspended, blocked, too many groups today …: the challenge works without a chat.
        RETURN NULL;
      END;
    END IF;

    UPDATE public.community_challenges SET conversation_id = chat_id WHERE id = challenge.id;
    PERFORM public.community_add_system_message(chat_id, 'challenge_linked', challenge.creator_id, '{}', info);
  ELSIF NOT EXISTS (
    SELECT 1 FROM public.conversation_members
    WHERE conversation_id = chat_id AND user_id = input_user_id AND left_at IS NULL
  ) THEN
    -- Only the owner may add people; in a linked older group that may be somebody else.
    SELECT user_id INTO owner_id FROM public.conversation_members
    WHERE conversation_id = chat_id AND role = 'owner' AND left_at IS NULL;
    IF owner_id IS DISTINCT FROM challenge.creator_id THEN
      RETURN chat_id;
    END IF;
    BEGIN
      PERFORM public.community_add_group_members(challenge.creator_id, chat_id, ARRAY[input_user_id]);
    EXCEPTION WHEN OTHERS THEN
      RETURN chat_id;
    END;
  END IF;

  PERFORM public.community_add_system_message(chat_id, 'challenge_joined', input_user_id, '{}', info);
  RETURN chat_id;
END;
$$;

REVOKE ALL ON FUNCTION public.community_challenge_sync_chat(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_challenge_sync_chat(uuid, uuid) TO service_role;

COMMENT ON FUNCTION public.community_challenge_sync_chat(uuid, uuid) IS
  'C3: links or creates the group chat of a private challenge and adds a joiner. Backend only.';
