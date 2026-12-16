-- Community B2a: replies with quote, reactions and "delete for me" (docs/community/b2-plan.md).
--
-- Purely additive:
-- * messages gets two empty columns: reply_to_id (quoted message) and updated_at.
--   updated_at moves on every recall and reaction change. messages is already in the
--   supabase_realtime publication, so members get an UPDATE hint without a new channel;
--   the app then loads the changes through the backend (GET …/messages/changes).
-- * Two backend-only tables (RLS on, no client policy, see
--   docs/architecture-security-review-notes.md): reactions and messages hidden for one user.
-- * Two SECURITY DEFINER functions for the backend only, so membership, blocks, friendship,
--   message requests, guideline consent and suspension are checked like for sending.
--
-- Rollback: docs/community/rollback_community_message_reactions.sql

ALTER TABLE public.messages
  ADD COLUMN reply_to_id uuid REFERENCES public.messages(id) ON DELETE SET NULL,
  ADD COLUMN updated_at timestamptz;

CREATE INDEX messages_conversation_updated_idx
  ON public.messages (conversation_id, updated_at)
  WHERE updated_at IS NOT NULL;

-- Recalling a message (deleted_at) counts as a change.
CREATE FUNCTION public.community_touch_message_on_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN
    NEW.updated_at := clock_timestamp();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER messages_touch_on_delete
  BEFORE UPDATE OF deleted_at ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.community_touch_message_on_delete();

-- One reaction per person and message; any single emoji (the backend validates it).
CREATE TABLE public.community_message_reactions (
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  emoji text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id),
  CONSTRAINT community_message_reactions_emoji_check
    CHECK (char_length(emoji) BETWEEN 1 AND 32 AND emoji !~ '\s')
);

CREATE INDEX community_message_reactions_user_idx ON public.community_message_reactions (user_id);

ALTER TABLE public.community_message_reactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.community_message_reactions FROM anon, authenticated;
GRANT ALL ON TABLE public.community_message_reactions TO service_role;

COMMENT ON TABLE public.community_message_reactions IS
  'Chat message reactions (one per user and message). Written and read by the backend only.';

CREATE FUNCTION public.community_touch_message_on_reaction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.messages
  SET updated_at = clock_timestamp()
  WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.message_id ELSE NEW.message_id END;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.community_touch_message_on_reaction() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER community_message_reactions_touch
  AFTER INSERT OR UPDATE OR DELETE ON public.community_message_reactions
  FOR EACH ROW EXECUTE FUNCTION public.community_touch_message_on_reaction();

-- "Für mich löschen": hidden only for this user, on all of their devices.
CREATE TABLE public.community_hidden_messages (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  hidden_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, message_id)
);

CREATE INDEX community_hidden_messages_message_idx ON public.community_hidden_messages (message_id);

ALTER TABLE public.community_hidden_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.community_hidden_messages FROM anon, authenticated;
GRANT ALL ON TABLE public.community_hidden_messages TO service_role;

COMMENT ON TABLE public.community_hidden_messages IS
  'Messages a user deleted for themselves only. Backend only.';

-- May input_user_id interact (react) in this conversation right now? Same rules as sending.
CREATE FUNCTION public.community_assert_can_interact(input_user_id uuid, input_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target public.conversations%ROWTYPE;
  other_user_id uuid;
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

  IF target.type = 'direct' THEN
    other_user_id := CASE WHEN target.direct_user_low = input_user_id
      THEN target.direct_user_high ELSE target.direct_user_low END;
    IF public.community_users_blocked(input_user_id, other_user_id) THEN
      RAISE EXCEPTION USING ERRCODE = 'GRBLK', MESSAGE = 'Users blocked';
    END IF;
    IF NOT public.community_are_friends(input_user_id, other_user_id)
       AND target.request_status IS DISTINCT FROM 'accepted' THEN
      RAISE EXCEPTION USING ERRCODE = 'GRNFR', MESSAGE = 'Users are not friends';
    END IF;
  END IF;
END;
$$;

-- Sets (or replaces) the caller's reaction. Returns whether something changed and who
-- wrote the message (for the push notification).
CREATE FUNCTION public.community_set_reaction(
  input_user_id uuid,
  input_conversation_id uuid,
  input_message_id uuid,
  input_emoji text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target public.messages%ROWTYPE;
  previous text;
BEGIN
  PERFORM public.community_assert_can_interact(input_user_id, input_conversation_id);

  SELECT * INTO target FROM public.messages
  WHERE id = input_message_id AND conversation_id = input_conversation_id;

  IF NOT FOUND OR EXISTS (
    SELECT 1 FROM public.user_blocks
    WHERE blocker_id = input_user_id AND blocked_id = target.sender_id
  ) OR EXISTS (
    SELECT 1 FROM public.community_hidden_messages
    WHERE user_id = input_user_id AND message_id = input_message_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Message not found';
  END IF;

  IF target.kind = 'system' OR target.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'This message cannot get reactions';
  END IF;

  SELECT emoji INTO previous FROM public.community_message_reactions
  WHERE message_id = input_message_id AND user_id = input_user_id;

  IF previous IS NOT DISTINCT FROM input_emoji THEN
    RETURN jsonb_build_object('changed', false, 'sender_id', target.sender_id);
  END IF;

  INSERT INTO public.community_message_reactions (message_id, user_id, emoji)
  VALUES (input_message_id, input_user_id, input_emoji)
  ON CONFLICT (message_id, user_id) DO UPDATE SET emoji = excluded.emoji, created_at = now();

  RETURN jsonb_build_object('changed', true, 'sender_id', target.sender_id);
END;
$$;

-- Text message that quotes another message of the same conversation. All send checks run
-- in community_send_message; the quote is attached only to a newly inserted message.
CREATE FUNCTION public.community_send_text_reply(
  input_user_id uuid,
  input_conversation_id uuid,
  input_client_message_id text,
  input_body text,
  input_reply_to_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  quoted public.messages%ROWTYPE;
  result jsonb;
BEGIN
  SELECT * INTO quoted FROM public.messages
  WHERE id = input_reply_to_id AND conversation_id = input_conversation_id;

  IF NOT FOUND OR quoted.kind = 'system' OR quoted.deleted_at IS NOT NULL OR EXISTS (
    SELECT 1 FROM public.user_blocks
    WHERE blocker_id = input_user_id AND blocked_id = quoted.sender_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid reply target';
  END IF;

  result := public.community_send_message(
    input_user_id, input_conversation_id, input_client_message_id, 'text', input_body, NULL
  );

  IF (result ->> 'inserted')::boolean THEN
    UPDATE public.messages SET reply_to_id = input_reply_to_id
    WHERE id = (result ->> 'message_id')::uuid;
  END IF;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.community_touch_message_on_delete() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_assert_can_interact(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_set_reaction(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_send_text_reply(uuid, uuid, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_assert_can_interact(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_set_reaction(uuid, uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_send_text_reply(uuid, uuid, text, text, uuid) TO service_role;
