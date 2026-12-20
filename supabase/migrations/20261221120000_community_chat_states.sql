-- Community B3: pin and archive chats in one's own chat list (docs/community/b3-plan.md).
--
-- Purely additive for old builds:
-- * Backend-only table community_chat_states (RLS on, no client policy, see
--   docs/architecture-security-review-notes.md): per member pinned_at / archived_at.
--   Only the member's own view changes, the other people in the chat learn nothing.
-- * Up to 3 pinned chats per person (GRPIN). Archiving a chat unpins it, pinning an archived
--   chat takes it out of the archive. Open message requests can be neither.
-- * Leaving a group (or being removed) drops the state, so a later re-invite starts clean.
-- * The backend leaves archived chats out of pushes and the unread badge. Old builds still
--   list archived chats as before (the list only hides them when the app asks for view=main).
--
-- Rollback: docs/community/rollback_community_chat_states.sql

CREATE TABLE public.community_chat_states (
  conversation_id uuid NOT NULL,
  user_id uuid NOT NULL,
  pinned_at timestamptz,
  archived_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id),
  FOREIGN KEY (conversation_id, user_id)
    REFERENCES public.conversation_members (conversation_id, user_id) ON DELETE CASCADE,
  CONSTRAINT community_chat_states_pin_or_archive_check CHECK (pinned_at IS NULL OR archived_at IS NULL)
);

CREATE INDEX community_chat_states_user_idx ON public.community_chat_states (user_id);

ALTER TABLE public.community_chat_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.community_chat_states FROM anon, authenticated;
GRANT ALL ON TABLE public.community_chat_states TO service_role;

COMMENT ON TABLE public.community_chat_states IS
  'Per-member chat list state (pinned, archived). Backend only.';

CREATE FUNCTION public.community_set_chat_state(
  input_user_id uuid,
  input_conversation_id uuid,
  input_pinned boolean DEFAULT NULL,
  input_archived boolean DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  request_state text;
  current_pinned timestamptz;
  current_archived timestamptz;
  next_pinned timestamptz;
  next_archived timestamptz;
  pin_count int;
BEGIN
  IF input_pinned IS NULL AND input_archived IS NULL THEN
    RAISE EXCEPTION 'nothing to change' USING ERRCODE = '22023';
  END IF;

  -- Serialises one person's pin changes so the limit of 3 holds under concurrent requests.
  PERFORM pg_advisory_xact_lock(hashtextextended('community_chat_states:' || input_user_id::text, 0));

  SELECT conversation.request_status INTO request_state
  FROM public.conversation_members AS member
  JOIN public.conversations AS conversation ON conversation.id = member.conversation_id
  WHERE member.conversation_id = input_conversation_id
    AND member.user_id = input_user_id
    AND member.left_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'conversation not found' USING ERRCODE = 'P0002';
  END IF;

  IF request_state IN ('pending', 'declined') THEN
    RAISE EXCEPTION 'message requests cannot be pinned or archived' USING ERRCODE = '22023';
  END IF;

  SELECT state.pinned_at, state.archived_at INTO current_pinned, current_archived
  FROM public.community_chat_states AS state
  WHERE state.conversation_id = input_conversation_id AND state.user_id = input_user_id;

  next_pinned := current_pinned;
  next_archived := current_archived;

  IF input_archived IS TRUE THEN
    next_archived := coalesce(current_archived, now());
    next_pinned := NULL;
  ELSIF input_archived IS FALSE THEN
    next_archived := NULL;
  END IF;

  IF input_pinned IS TRUE THEN
    next_pinned := coalesce(current_pinned, clock_timestamp());
    next_archived := NULL;
  ELSIF input_pinned IS FALSE THEN
    next_pinned := NULL;
  END IF;

  IF next_pinned IS NOT NULL AND current_pinned IS NULL THEN
    SELECT count(*)::int INTO pin_count
    FROM public.community_chat_states AS state
    JOIN public.conversation_members AS member
      ON member.conversation_id = state.conversation_id AND member.user_id = state.user_id
    WHERE state.user_id = input_user_id
      AND state.pinned_at IS NOT NULL
      AND member.left_at IS NULL;
    IF pin_count >= 3 THEN
      RAISE EXCEPTION 'at most 3 pinned chats' USING ERRCODE = 'GRPIN';
    END IF;
  END IF;

  IF next_pinned IS NULL AND next_archived IS NULL THEN
    DELETE FROM public.community_chat_states
    WHERE conversation_id = input_conversation_id AND user_id = input_user_id;
  ELSE
    INSERT INTO public.community_chat_states (conversation_id, user_id, pinned_at, archived_at, updated_at)
    VALUES (input_conversation_id, input_user_id, next_pinned, next_archived, now())
    ON CONFLICT (conversation_id, user_id) DO UPDATE
    SET pinned_at = EXCLUDED.pinned_at, archived_at = EXCLUDED.archived_at, updated_at = now();
  END IF;

  RETURN jsonb_build_object('pinned', next_pinned IS NOT NULL, 'archived', next_archived IS NOT NULL);
END;
$$;

-- Leaving a group (or being removed) forgets pin and archive.
CREATE FUNCTION public.community_clear_chat_state_after_leave()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.community_chat_states
  WHERE conversation_id = NEW.conversation_id AND user_id = NEW.user_id;
  RETURN NULL;
END;
$$;

CREATE TRIGGER conversation_members_clear_chat_state_after_leave
AFTER UPDATE OF left_at ON public.conversation_members
FOR EACH ROW
WHEN (OLD.left_at IS NULL AND NEW.left_at IS NOT NULL)
EXECUTE FUNCTION public.community_clear_chat_state_after_leave();

REVOKE ALL ON FUNCTION public.community_clear_chat_state_after_leave() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_set_chat_state(uuid, uuid, boolean, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_set_chat_state(uuid, uuid, boolean, boolean) TO service_role;
