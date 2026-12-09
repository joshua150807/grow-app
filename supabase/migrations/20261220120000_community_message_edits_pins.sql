-- Community B2b: edit, forward, pin, group admins and the notification level "Erwähnungen"
-- (docs/community/b2-plan.md).
--
-- Purely additive for old builds:
-- * messages gets edited_at and forwarded (default false). Edits and pin changes move
--   updated_at (B2a), so members get the realtime UPDATE hint and load the change through
--   the backend (GET …/messages/changes).
-- * conversation_members.role may now also be 'admin'. Old builds read any role other than
--   'owner' as 'member'. Owner-only actions (rename, members) stay owner-only.
-- * Backend-only tables (RLS on, no client policy, see docs/architecture-security-review-notes.md):
--   previous versions of edited messages (moderation only), pinned messages, per-member
--   notification level.
-- * A message report keeps the previous versions of the message in its snapshot, so nobody
--   can edit an insult away before a moderator looks at it.
--
-- Rollback: docs/community/rollback_community_message_edits_pins.sql

ALTER TABLE public.messages
  ADD COLUMN edited_at timestamptz,
  ADD COLUMN forwarded boolean NOT NULL DEFAULT false;

ALTER TABLE public.conversation_members
  DROP CONSTRAINT conversation_members_role_check,
  ADD CONSTRAINT conversation_members_role_check CHECK (role IN ('owner', 'admin', 'member'));

-- Previous versions of edited messages. Never shown to other users.
CREATE TABLE public.community_message_edits (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  previous_body text NOT NULL,
  edited_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX community_message_edits_message_idx ON public.community_message_edits (message_id, edited_at);

ALTER TABLE public.community_message_edits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.community_message_edits FROM anon, authenticated;
GRANT ALL ON TABLE public.community_message_edits TO service_role;

COMMENT ON TABLE public.community_message_edits IS
  'Earlier versions of edited chat messages, for reports and moderation only. Backend only.';

-- Pinned messages: at most 3 per conversation (the oldest pin drops out).
CREATE TABLE public.community_pinned_messages (
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  pinned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  pinned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (conversation_id, message_id)
);

CREATE INDEX community_pinned_messages_message_idx ON public.community_pinned_messages (message_id);

ALTER TABLE public.community_pinned_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.community_pinned_messages FROM anon, authenticated;
GRANT ALL ON TABLE public.community_pinned_messages TO service_role;

COMMENT ON TABLE public.community_pinned_messages IS
  'Pinned chat messages (max 3 per conversation). Backend only.';

-- Notification level per member: all · mentions · off. No row = derived from muted_until
-- (old builds only know mute on/off).
CREATE TABLE public.community_member_preferences (
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  notify_level text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id),
  CONSTRAINT community_member_preferences_level_check CHECK (notify_level IN ('all', 'mentions', 'off'))
);

CREATE INDEX community_member_preferences_user_idx ON public.community_member_preferences (user_id);

ALTER TABLE public.community_member_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.community_member_preferences FROM anon, authenticated;
GRANT ALL ON TABLE public.community_member_preferences TO service_role;

COMMENT ON TABLE public.community_member_preferences IS
  'Per-member chat notification level (all, mentions, off). Backend only.';

-- Message reports keep the earlier versions of the message.
CREATE FUNCTION public.community_report_add_previous_versions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  versions jsonb;
BEGIN
  IF NEW.target_type = 'message' THEN
    SELECT jsonb_agg(jsonb_build_object('body', edit.previous_body, 'replaced_at', edit.edited_at) ORDER BY edit.edited_at)
    INTO versions
    FROM public.community_message_edits AS edit
    WHERE edit.message_id = NEW.target_id;
    IF versions IS NOT NULL THEN
      NEW.snapshot := coalesce(NEW.snapshot, '{}'::jsonb) || jsonb_build_object('previous_versions', versions);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.community_report_add_previous_versions() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER content_reports_add_previous_versions
  BEFORE INSERT ON public.content_reports
  FOR EACH ROW EXECUTE FUNCTION public.community_report_add_previous_versions();

-- Edits an own text message within 15 minutes. Same send rules as sending (blocks, requests,
-- consent, suspension). The earlier text goes to community_message_edits.
CREATE FUNCTION public.community_edit_message(
  input_user_id uuid,
  input_conversation_id uuid,
  input_message_id uuid,
  input_body text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target public.messages%ROWTYPE;
  clean_body text;
BEGIN
  PERFORM public.community_assert_can_interact(input_user_id, input_conversation_id);

  SELECT * INTO target FROM public.messages
  WHERE id = input_message_id AND conversation_id = input_conversation_id AND sender_id = input_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Message not found';
  END IF;
  IF target.kind <> 'text' OR target.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'This message cannot be edited';
  END IF;
  IF target.created_at < clock_timestamp() - interval '15 minutes' THEN
    RAISE EXCEPTION USING ERRCODE = 'GREDT', MESSAGE = 'Edit window is over';
  END IF;

  clean_body := nullif(btrim(coalesce(input_body, '')), '');
  IF clean_body IS NULL OR char_length(clean_body) > 2000 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid message body';
  END IF;

  IF clean_body = target.body THEN
    RETURN jsonb_build_object('changed', false);
  END IF;

  INSERT INTO public.community_message_edits (message_id, previous_body)
  VALUES (target.id, target.body);

  UPDATE public.messages
  SET body = clean_body, edited_at = now(), updated_at = clock_timestamp()
  WHERE id = target.id;

  RETURN jsonb_build_object('changed', true);
END;
$$;

-- Forwards a text, Seed or post message into another conversation. The source must be a
-- message the caller can see; every send rule of the target runs in the send function.
-- "Weitergeleitet" is set only on a newly inserted message; the original sender is not stored.
CREATE FUNCTION public.community_forward_message(
  input_user_id uuid,
  input_message_id uuid,
  input_target_conversation_id uuid,
  input_client_message_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  source public.messages%ROWTYPE;
  result jsonb;
BEGIN
  SELECT message.* INTO source
  FROM public.messages AS message
  JOIN public.conversation_members AS member
    ON member.conversation_id = message.conversation_id
   AND member.user_id = input_user_id
   AND member.left_at IS NULL
  WHERE message.id = input_message_id;

  IF NOT FOUND OR EXISTS (
    SELECT 1 FROM public.community_hidden_messages
    WHERE user_id = input_user_id AND message_id = input_message_id
  ) OR EXISTS (
    SELECT 1 FROM public.user_blocks
    WHERE blocker_id = input_user_id AND blocked_id = source.sender_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Message not found';
  END IF;

  IF source.deleted_at IS NOT NULL OR source.kind NOT IN ('text', 'video_share', 'post_share') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'This message cannot be forwarded';
  END IF;

  IF source.kind = 'post_share' THEN
    result := public.community_send_post_share(
      input_user_id, input_target_conversation_id, input_client_message_id, source.post_id, source.body
    );
  ELSE
    result := public.community_send_message(
      input_user_id, input_target_conversation_id, input_client_message_id, source.kind, source.body, source.video_id
    );
  END IF;

  IF (result ->> 'inserted')::boolean THEN
    UPDATE public.messages SET forwarded = true
    WHERE id = (result ->> 'message_id')::uuid;
  END IF;

  RETURN result;
END;
$$;

-- Pins or unpins a message. Direct chats: both members. Groups: owner and admins.
-- A fourth pin removes the oldest. Pinning in a group writes a system message.
CREATE FUNCTION public.community_set_pin(
  input_user_id uuid,
  input_conversation_id uuid,
  input_message_id uuid,
  input_pinned boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  conversation_type text;
  caller_role text;
  target public.messages%ROWTYPE;
  dropped uuid;
BEGIN
  PERFORM public.community_assert_can_interact(input_user_id, input_conversation_id);

  SELECT conversation.type INTO conversation_type
  FROM public.conversations AS conversation
  WHERE conversation.id = input_conversation_id
  FOR UPDATE;

  SELECT member.role INTO caller_role
  FROM public.conversation_members AS member
  WHERE member.conversation_id = input_conversation_id
    AND member.user_id = input_user_id
    AND member.left_at IS NULL;

  IF conversation_type = 'group' AND caller_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION USING ERRCODE = 'GRFOR', MESSAGE = 'Only admins can pin messages';
  END IF;

  IF NOT input_pinned THEN
    DELETE FROM public.community_pinned_messages
    WHERE conversation_id = input_conversation_id AND message_id = input_message_id;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('changed', false);
    END IF;
    UPDATE public.messages SET updated_at = clock_timestamp() WHERE id = input_message_id;
    RETURN jsonb_build_object('changed', true);
  END IF;

  SELECT * INTO target FROM public.messages
  WHERE id = input_message_id AND conversation_id = input_conversation_id;

  IF NOT FOUND OR EXISTS (
    SELECT 1 FROM public.community_hidden_messages
    WHERE user_id = input_user_id AND message_id = input_message_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Message not found';
  END IF;
  IF target.kind = 'system' OR target.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'This message cannot be pinned';
  END IF;

  INSERT INTO public.community_pinned_messages (conversation_id, message_id, pinned_by)
  VALUES (input_conversation_id, input_message_id, input_user_id)
  ON CONFLICT (conversation_id, message_id) DO NOTHING;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('changed', false);
  END IF;

  -- Recalled messages do not count; more than 3 live pins: the oldest drops out.
  DELETE FROM public.community_pinned_messages AS pin
  USING public.messages AS message
  WHERE pin.conversation_id = input_conversation_id
    AND message.id = pin.message_id
    AND message.deleted_at IS NOT NULL;

  IF (SELECT count(*) FROM public.community_pinned_messages WHERE conversation_id = input_conversation_id) > 3 THEN
    SELECT pin.message_id INTO dropped
    FROM public.community_pinned_messages AS pin
    WHERE pin.conversation_id = input_conversation_id
    ORDER BY pin.pinned_at ASC, pin.message_id ASC
    LIMIT 1;
    DELETE FROM public.community_pinned_messages
    WHERE conversation_id = input_conversation_id AND message_id = dropped;
    UPDATE public.messages SET updated_at = clock_timestamp() WHERE id = dropped;
  ELSE
    dropped := NULL;
  END IF;

  UPDATE public.messages SET updated_at = clock_timestamp() WHERE id = input_message_id;

  -- Groups only: old builds show unknown system messages as "Gruppe aktualisiert".
  IF conversation_type = 'group' THEN
    PERFORM public.community_add_system_message(
      input_conversation_id, 'message_pinned', input_user_id, '{}',
      jsonb_build_object('message_id', input_message_id)
    );
  END IF;

  RETURN jsonb_build_object('changed', true, 'dropped_message_id', dropped);
END;
$$;

-- The group owner makes a member an admin or takes the role back.
CREATE FUNCTION public.community_set_member_role(
  input_user_id uuid,
  input_conversation_id uuid,
  input_member_id uuid,
  input_role text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller_role text;
  member_role text;
BEGIN
  PERFORM public.community_assert_can_act(input_user_id);
  caller_role := public.community_lock_group(input_user_id, input_conversation_id);

  IF caller_role <> 'owner' THEN
    RAISE EXCEPTION USING ERRCODE = 'GRFOR', MESSAGE = 'Only the owner can change roles';
  END IF;
  IF input_role NOT IN ('admin', 'member') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid role';
  END IF;
  IF input_member_id = input_user_id THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Owner cannot change own role';
  END IF;

  SELECT member.role INTO member_role
  FROM public.conversation_members AS member
  WHERE member.conversation_id = input_conversation_id
    AND member.user_id = input_member_id
    AND member.left_at IS NULL
  FOR UPDATE;

  IF member_role IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'User is not an active member';
  END IF;
  IF member_role = input_role THEN
    RETURN jsonb_build_object('changed', false);
  END IF;

  UPDATE public.conversation_members
  SET role = input_role
  WHERE conversation_id = input_conversation_id AND user_id = input_member_id;

  PERFORM public.community_add_system_message(
    input_conversation_id,
    CASE WHEN input_role = 'admin' THEN 'admin_added' ELSE 'admin_removed' END,
    input_user_id,
    ARRAY[input_member_id]
  );

  RETURN jsonb_build_object('changed', true);
END;
$$;

REVOKE ALL ON FUNCTION public.community_edit_message(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_forward_message(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_set_pin(uuid, uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_set_member_role(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_edit_message(uuid, uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_forward_message(uuid, uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_set_pin(uuid, uuid, uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_set_member_role(uuid, uuid, uuid, text) TO service_role;
