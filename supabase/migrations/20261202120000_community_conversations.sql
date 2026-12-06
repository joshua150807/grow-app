-- Community V1 conversations (T3): direct + group conversations, members, messages.
-- Additive only. Clients may SELECT conversations they are an active member of (needed for
-- Supabase Realtime); every write goes through the backend via service_role RPCs.
--
-- Custom SQLSTATEs: GRNFR not friends · GRBLK blocked · GRRLM rate cap
--                   GRTOS guidelines missing · GRSUS suspended · GRVID video unavailable

-- T0 preflight (30.11.2026): public.videos.id is uuid in production.
DO $$
DECLARE
  video_id_type text;
BEGIN
  SELECT c.data_type INTO video_id_type
  FROM information_schema.columns AS c
  WHERE c.table_schema = 'public' AND c.table_name = 'videos' AND c.column_name = 'id';

  IF video_id_type IS DISTINCT FROM 'uuid' THEN
    RAISE EXCEPTION 'community conversations migration expects public.videos.id uuid, found %', video_id_type;
  END IF;
END $$;

CREATE TABLE public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL,
  title text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  direct_user_low uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  direct_user_high uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  last_message_id uuid,
  last_message_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT conversations_type_check CHECK (type IN ('direct', 'group')),
  CONSTRAINT conversations_title_check CHECK (
    (type = 'group' AND title IS NOT NULL AND char_length(btrim(title)) BETWEEN 1 AND 50)
    OR (type = 'direct' AND title IS NULL)
  ),
  CONSTRAINT conversations_direct_pair_check CHECK (
    (type = 'direct') = (direct_user_low IS NOT NULL AND direct_user_high IS NOT NULL)
  ),
  CONSTRAINT conversations_direct_order_check CHECK (
    direct_user_low IS NULL OR direct_user_low < direct_user_high
  )
);

CREATE UNIQUE INDEX conversations_direct_pair_idx
  ON public.conversations (direct_user_low, direct_user_high)
  WHERE type = 'direct';
CREATE INDEX conversations_sort_idx
  ON public.conversations ((coalesce(last_message_at, created_at)) DESC, id DESC);

CREATE TABLE public.conversation_members (
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member',
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  removed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  last_read_message_id uuid,
  last_read_at timestamptz,
  muted_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id),
  CONSTRAINT conversation_members_role_check CHECK (role IN ('owner', 'member'))
);

CREATE UNIQUE INDEX conversation_members_one_owner_idx
  ON public.conversation_members (conversation_id)
  WHERE role = 'owner' AND left_at IS NULL;
CREATE INDEX conversation_members_user_active_idx
  ON public.conversation_members (user_id, conversation_id)
  WHERE left_at IS NULL;

CREATE TABLE public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  body text,
  video_id uuid REFERENCES public.videos(id) ON DELETE SET NULL,
  system_event jsonb,
  client_message_id text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  deleted_at timestamptz,
  deleted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT messages_kind_check CHECK (kind IN ('text', 'video_share', 'system')),
  CONSTRAINT messages_body_length_check CHECK (body IS NULL OR char_length(body) <= 2000),
  CONSTRAINT messages_text_body_check CHECK (
    kind <> 'text' OR deleted_at IS NOT NULL OR char_length(btrim(coalesce(body, ''))) >= 1
  ),
  CONSTRAINT messages_video_kind_check CHECK (kind = 'video_share' OR video_id IS NULL),
  CONSTRAINT messages_system_check CHECK ((kind = 'system') = (system_event IS NOT NULL)),
  CONSTRAINT messages_sender_check CHECK (kind = 'system' OR sender_id IS NOT NULL),
  CONSTRAINT messages_client_id_check CHECK (
    client_message_id IS NULL OR char_length(client_message_id) BETWEEN 8 AND 128
  ),
  CONSTRAINT messages_sender_client_id_key UNIQUE (sender_id, client_message_id)
);

CREATE INDEX messages_conversation_cursor_idx
  ON public.messages (conversation_id, created_at DESC, id DESC);
CREATE INDEX messages_sender_created_idx
  ON public.messages (sender_id, created_at DESC);

ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.conversations FROM anon, authenticated;
REVOKE ALL ON TABLE public.conversation_members FROM anon, authenticated;
REVOKE ALL ON TABLE public.messages FROM anon, authenticated;
GRANT SELECT ON TABLE public.conversations TO authenticated;
GRANT SELECT ON TABLE public.conversation_members TO authenticated;
GRANT SELECT ON TABLE public.messages TO authenticated;
GRANT ALL ON TABLE public.conversations TO service_role;
GRANT ALL ON TABLE public.conversation_members TO service_role;
GRANT ALL ON TABLE public.messages TO service_role;

-- SECURITY DEFINER so member policies do not recurse into conversation_members RLS.
-- Uses auth.uid() only, so it cannot be used to probe other users.
CREATE FUNCTION public.community_is_conversation_member(target_conversation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.conversation_members AS member
    WHERE member.conversation_id = target_conversation_id
      AND member.user_id = (select auth.uid())
      AND member.left_at IS NULL
  )
$$;

REVOKE ALL ON FUNCTION public.community_is_conversation_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.community_is_conversation_member(uuid) TO authenticated, service_role;

CREATE POLICY "Grow conversations select member"
  ON public.conversations
  FOR SELECT
  TO authenticated
  USING (public.community_is_conversation_member(id));

CREATE POLICY "Grow conversation members select member"
  ON public.conversation_members
  FOR SELECT
  TO authenticated
  USING (public.community_is_conversation_member(conversation_id));

-- Messages from people I blocked never reach me, also not via Realtime.
CREATE POLICY "Grow messages select member"
  ON public.messages
  FOR SELECT
  TO authenticated
  USING (
    public.community_is_conversation_member(conversation_id)
    AND (sender_id IS NULL OR NOT public.community_has_blocked(sender_id))
  );

CREATE FUNCTION public.set_community_conversation_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER conversations_set_updated_at
BEFORE UPDATE ON public.conversations
FOR EACH ROW EXECUTE FUNCTION public.set_community_conversation_updated_at();

CREATE TRIGGER conversation_members_set_updated_at
BEFORE UPDATE ON public.conversation_members
FOR EACH ROW EXECUTE FUNCTION public.set_community_conversation_updated_at();

REVOKE ALL ON FUNCTION public.set_community_conversation_updated_at() FROM PUBLIC, anon, authenticated;

-- Realtime: only messages are published. Membership/title changes arrive as system messages.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'messages'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- RPCs (backend only)
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.community_get_or_create_direct(input_user_id uuid, input_other_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pair_low uuid;
  pair_high uuid;
  direct_conversation_id uuid;
BEGIN
  PERFORM public.community_assert_can_act(input_user_id);

  IF input_other_id IS NULL OR input_other_id = input_user_id THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid conversation partner';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = input_other_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'User not found';
  END IF;
  IF public.community_users_blocked(input_user_id, input_other_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'GRBLK', MESSAGE = 'Users blocked';
  END IF;
  IF NOT public.community_are_friends(input_user_id, input_other_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'GRNFR', MESSAGE = 'Users are not friends';
  END IF;

  pair_low := LEAST(input_user_id, input_other_id);
  pair_high := GREATEST(input_user_id, input_other_id);

  INSERT INTO public.conversations (type, created_by, direct_user_low, direct_user_high)
  VALUES ('direct', input_user_id, pair_low, pair_high)
  ON CONFLICT (direct_user_low, direct_user_high) WHERE type = 'direct' DO NOTHING
  RETURNING id INTO direct_conversation_id;

  IF direct_conversation_id IS NULL THEN
    SELECT conversation.id INTO direct_conversation_id
    FROM public.conversations AS conversation
    WHERE conversation.type = 'direct'
      AND conversation.direct_user_low = pair_low
      AND conversation.direct_user_high = pair_high;
  END IF;

  INSERT INTO public.conversation_members (conversation_id, user_id, role)
  VALUES (direct_conversation_id, pair_low, 'member'), (direct_conversation_id, pair_high, 'member')
  ON CONFLICT (conversation_id, user_id) DO NOTHING;

  RETURN direct_conversation_id;
END;
$$;

CREATE FUNCTION public.community_send_message(
  input_user_id uuid,
  input_conversation_id uuid,
  input_client_message_id text,
  input_kind text,
  input_body text,
  input_video_id uuid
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

  -- Idempotent replay: same sender + client id returns the stored message.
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

  IF input_kind = 'text' THEN
    IF clean_body IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Message body required';
    END IF;
    IF input_video_id IS NOT NULL THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Text messages cannot reference videos';
    END IF;
  ELSIF input_kind = 'video_share' THEN
    IF input_video_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.videos WHERE id = input_video_id AND is_active IS TRUE
    ) THEN
      RAISE EXCEPTION USING ERRCODE = 'GRVID', MESSAGE = 'Video not available';
    END IF;
  ELSE
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid message kind';
  END IF;

  INSERT INTO public.messages (conversation_id, sender_id, kind, body, video_id, client_message_id)
  VALUES (input_conversation_id, input_user_id, input_kind, clean_body, input_video_id, input_client_message_id)
  ON CONFLICT ON CONSTRAINT messages_sender_client_id_key DO NOTHING
  RETURNING id, created_at INTO new_message_id, new_created_at;

  IF new_message_id IS NULL THEN
    -- Lost a race against a concurrent retry with the same client id.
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

CREATE FUNCTION public.community_mark_read(
  input_user_id uuid,
  input_conversation_id uuid,
  input_message_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  message_created_at timestamptz;
BEGIN
  SELECT message.created_at INTO message_created_at
  FROM public.messages AS message
  JOIN public.conversation_members AS member
    ON member.conversation_id = message.conversation_id
   AND member.user_id = input_user_id
   AND member.left_at IS NULL
  WHERE message.id = input_message_id
    AND message.conversation_id = input_conversation_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Message not found';
  END IF;

  -- Read state only moves forward.
  UPDATE public.conversation_members
  SET last_read_message_id = input_message_id, last_read_at = message_created_at
  WHERE conversation_id = input_conversation_id
    AND user_id = input_user_id
    AND (last_read_at IS NULL OR last_read_at < message_created_at);
END;
$$;

CREATE FUNCTION public.community_set_mute(
  input_user_id uuid,
  input_conversation_id uuid,
  input_muted_until timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.conversation_members
  SET muted_until = input_muted_until
  WHERE conversation_id = input_conversation_id
    AND user_id = input_user_id
    AND left_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Conversation not found';
  END IF;
END;
$$;

CREATE FUNCTION public.community_delete_message(input_user_id uuid, input_message_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_conversation_id uuid;
BEGIN
  UPDATE public.messages
  SET body = NULL, video_id = NULL, deleted_at = now(), deleted_by = input_user_id
  WHERE id = input_message_id
    AND sender_id = input_user_id
    AND kind <> 'system'
    AND deleted_at IS NULL
  RETURNING conversation_id INTO target_conversation_id;

  IF target_conversation_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Message not found';
  END IF;

  RETURN target_conversation_id;
END;
$$;

REVOKE ALL ON FUNCTION public.community_get_or_create_direct(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_send_message(uuid, uuid, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_mark_read(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_set_mute(uuid, uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_delete_message(uuid, uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.community_get_or_create_direct(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_send_message(uuid, uuid, text, text, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_mark_read(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_set_mute(uuid, uuid, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_delete_message(uuid, uuid) TO service_role;
