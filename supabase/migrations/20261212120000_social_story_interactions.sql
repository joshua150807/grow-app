-- Social-Profil V2 (S18a): story likes and story replies with a preview in the chat.
-- Additive only:
--   * New backend-only table story_likes (only the story's author sees who liked it).
--   * public.messages gets an optional story_id and the new kind 'story_reply'. Older app
--     versions show unknown kinds as plain text, so a reply still reads fine there.
--   * New function public.community_send_story_reply with the same rules as
--     community_send_post_share (friends-only direct chats for now; message requests for
--     everybody else follow in S18b). community_send_message stays unchanged.
-- Rollback: docs/profile-social/rollback_social_story_interactions.sql
-- Requires 20261211120000_social_stories_videos.sql (public.stories).

CREATE TABLE public.story_likes (
  story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (story_id, user_id)
);
CREATE INDEX story_likes_user_idx ON public.story_likes (user_id, created_at DESC);

ALTER TABLE public.story_likes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.story_likes FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.story_likes TO service_role;

ALTER TABLE public.messages
  ADD COLUMN story_id uuid REFERENCES public.stories(id) ON DELETE SET NULL;

ALTER TABLE public.messages
  DROP CONSTRAINT messages_kind_check,
  ADD CONSTRAINT messages_kind_check CHECK (kind IN ('text', 'video_share', 'system', 'post_share', 'story_reply')),
  ADD CONSTRAINT messages_story_kind_check CHECK (kind = 'story_reply' OR story_id IS NULL);

CREATE INDEX messages_story_idx ON public.messages (story_id) WHERE story_id IS NOT NULL;

-- Same rules as community_send_message (membership, friends-only direct chats, blocks,
-- 60 messages per minute, idempotent client ids). The backend checks beforehand that the
-- sender may see the story and that the chat is the direct chat with its author.
CREATE FUNCTION public.community_send_story_reply(
  input_user_id uuid,
  input_conversation_id uuid,
  input_client_message_id text,
  input_story_id uuid,
  input_body text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target public.conversations%ROWTYPE;
  other_user_id uuid;
  existing public.messages%ROWTYPE;
  clean_body text;
  new_message_id uuid;
  new_created_at timestamptz;
BEGIN
  PERFORM public.community_assert_can_act(input_user_id);

  SELECT conversation.* INTO target
  FROM public.conversations AS conversation
  JOIN public.conversation_members AS member
    ON member.conversation_id = conversation.id
   AND member.user_id = input_user_id
   AND member.left_at IS NULL
  WHERE conversation.id = input_conversation_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Conversation not found';
  END IF;

  IF input_client_message_id IS NULL OR char_length(input_client_message_id) NOT BETWEEN 8 AND 128 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid client message id';
  END IF;

  SELECT * INTO existing
  FROM public.messages
  WHERE sender_id = input_user_id AND client_message_id = input_client_message_id;

  IF FOUND THEN
    IF existing.conversation_id <> input_conversation_id THEN
      RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'Client message id already used';
    END IF;
    RETURN jsonb_build_object('message_id', existing.id, 'inserted', false);
  END IF;

  IF target.type = 'direct' THEN
    other_user_id := CASE WHEN target.direct_user_low = input_user_id
      THEN target.direct_user_high ELSE target.direct_user_low END;
    IF public.community_users_blocked(input_user_id, other_user_id) THEN
      RAISE EXCEPTION USING ERRCODE = 'GRBLK', MESSAGE = 'Users blocked';
    END IF;
    IF NOT public.community_are_friends(input_user_id, other_user_id) THEN
      RAISE EXCEPTION USING ERRCODE = 'GRNFR', MESSAGE = 'Users are not friends';
    END IF;
  END IF;

  IF (
    SELECT count(*) FROM public.messages
    WHERE sender_id = input_user_id AND created_at > clock_timestamp() - interval '60 seconds'
  ) >= 60 THEN
    RAISE EXCEPTION USING ERRCODE = 'GRRLM', MESSAGE = 'Too many messages';
  END IF;

  clean_body := nullif(btrim(coalesce(input_body, '')), '');
  IF clean_body IS NOT NULL AND char_length(clean_body) > 2000 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Message too long';
  END IF;

  -- Replies need text (a reply or a reaction emoji) and an active, published story.
  IF clean_body IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Message body required';
  END IF;
  IF input_story_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.stories
    WHERE id = input_story_id AND status = 'published' AND expires_at > clock_timestamp()
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Story not available';
  END IF;

  INSERT INTO public.messages (conversation_id, sender_id, kind, body, story_id, client_message_id)
  VALUES (input_conversation_id, input_user_id, 'story_reply', clean_body, input_story_id, input_client_message_id)
  ON CONFLICT ON CONSTRAINT messages_sender_client_id_key DO NOTHING
  RETURNING id, created_at INTO new_message_id, new_created_at;

  IF new_message_id IS NULL THEN
    SELECT * INTO existing
    FROM public.messages
    WHERE sender_id = input_user_id AND client_message_id = input_client_message_id;
    IF existing.conversation_id <> input_conversation_id THEN
      RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'Client message id already used';
    END IF;
    RETURN jsonb_build_object('message_id', existing.id, 'inserted', false);
  END IF;

  UPDATE public.conversations
  SET last_message_id = new_message_id, last_message_at = new_created_at
  WHERE id = input_conversation_id
    AND (last_message_at IS NULL OR last_message_at <= new_created_at);

  UPDATE public.conversation_members
  SET last_read_message_id = new_message_id, last_read_at = new_created_at
  WHERE conversation_id = input_conversation_id AND user_id = input_user_id;

  RETURN jsonb_build_object('message_id', new_message_id, 'inserted', true);
END;
$$;

REVOKE ALL ON FUNCTION public.community_send_story_reply(uuid, uuid, text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_send_story_reply(uuid, uuid, text, uuid, text) TO service_role;
