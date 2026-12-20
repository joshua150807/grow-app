-- Community B8: messages from everyone as message requests + "Wer darf mir schreiben".
-- Additive, with changed checks (docs/community/b8-plan.md):
--   * community_user_settings.message_permission ('everyone' | 'following' | 'friends'),
--     default 'everyone'.
--   * conversations.request_started_at: when the current request was opened (counts the
--     requester's messages and the daily limit).
--   * New: community_message_access, community_request_text_count,
--     community_open_message_request (POST /v1/community/conversations/direct).
--   * community_send_message (same signature): the requester may send up to 3 text messages
--     into their own open (or silently deleted) request. Friends and accepted chats are
--     checked exactly as before.
--   * community_send_story_reply (same signature): story replies also into a deleted request
--     (they stay invisible to the recipient, as with any deleted request).
--   * community_open_story_request (same signature): a deleted request is only reopened
--     after 30 days.
-- Photos, voice messages and GIFs keep their own functions, which still need friends or an
-- accepted request.
-- Rollback: docs/community/rollback_community_message_permission.sql
-- Requires 20261213120000_social_message_requests.sql and 20261218120000_community_presence.sql.

ALTER TABLE public.community_user_settings
  ADD COLUMN message_permission text NOT NULL DEFAULT 'everyone',
  ADD CONSTRAINT community_user_settings_message_permission_check
    CHECK (message_permission IN ('everyone', 'following', 'friends'));

ALTER TABLE public.conversations
  ADD COLUMN request_started_at timestamptz;

UPDATE public.conversations
SET request_started_at = request_updated_at
WHERE request_status = 'pending';

CREATE INDEX conversations_request_started_idx ON public.conversations (request_from, request_started_at)
  WHERE request_started_at IS NOT NULL;

-- May input_sender_id write to input_recipient_id? 'friends' | 'direct' (the recipient follows
-- the sender: an ordinary chat) | 'request' (lands in the message requests) | 'none'.
CREATE FUNCTION public.community_message_access(input_sender_id uuid, input_recipient_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  permission text;
BEGIN
  IF input_sender_id IS NULL OR input_recipient_id IS NULL OR input_sender_id = input_recipient_id THEN
    RETURN 'none';
  END IF;
  IF public.community_users_blocked(input_sender_id, input_recipient_id) THEN
    RETURN 'none';
  END IF;
  IF public.community_are_friends(input_sender_id, input_recipient_id) THEN
    RETURN 'friends';
  END IF;

  permission := coalesce(
    (SELECT settings.message_permission FROM public.community_user_settings AS settings WHERE settings.user_id = input_recipient_id),
    'everyone'
  );
  IF permission <> 'friends' AND EXISTS (
    SELECT 1 FROM public.follows AS follow
    WHERE follow.follower_id = input_recipient_id
      AND follow.followee_id = input_sender_id
      AND follow.status = 'accepted'
  ) THEN
    RETURN 'direct';
  END IF;
  IF permission = 'everyone' THEN
    RETURN 'request';
  END IF;
  RETURN 'none';
END;
$$;

-- Text messages the requester sent into the current request (deleted ones count too).
CREATE FUNCTION public.community_request_text_count(input_conversation_id uuid, input_user_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT count(*)::int
  FROM public.messages AS message
  JOIN public.conversations AS conversation ON conversation.id = message.conversation_id
  WHERE message.conversation_id = input_conversation_id
    AND message.sender_id = input_user_id
    AND message.kind = 'text'
    AND message.created_at >= coalesce(conversation.request_started_at, '-infinity'::timestamptz);
$$;

-- Direct chat with anybody (B8). Friends get their ordinary chat. Otherwise the recipient's
-- setting decides: an ordinary chat when they follow the sender, an open request, or
-- GRNMA. Writing to someone whose request is open accepts it. A request the recipient
-- deleted stays deleted for 30 days without telling the requester. At most 20 new requests
-- per person and day.
CREATE FUNCTION public.community_open_message_request(input_user_id uuid, input_other_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pair_low uuid;
  pair_high uuid;
  target public.conversations%ROWTYPE;
  access text;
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
  IF public.community_are_friends(input_user_id, input_other_id) THEN
    RETURN public.community_get_or_create_direct(input_user_id, input_other_id);
  END IF;

  access := public.community_message_access(input_user_id, input_other_id);
  pair_low := LEAST(input_user_id, input_other_id);
  pair_high := GREATEST(input_user_id, input_other_id);

  INSERT INTO public.conversations (type, created_by, direct_user_low, direct_user_high)
  VALUES ('direct', input_user_id, pair_low, pair_high)
  ON CONFLICT (direct_user_low, direct_user_high) WHERE type = 'direct' DO NOTHING;

  SELECT conversation.* INTO target
  FROM public.conversations AS conversation
  WHERE conversation.type = 'direct'
    AND conversation.direct_user_low = pair_low
    AND conversation.direct_user_high = pair_high
  FOR UPDATE;

  IF target.request_status = 'accepted' THEN
    NULL;
  ELSIF target.request_status IN ('pending', 'declined') AND target.request_from <> input_user_id THEN
    -- The other person asked first: writing back accepts their request.
    UPDATE public.conversations SET request_status = 'accepted', request_updated_at = now() WHERE id = target.id;
  ELSIF target.request_status = 'pending' THEN
    IF access = 'direct' THEN
      UPDATE public.conversations SET request_status = 'accepted', request_updated_at = now() WHERE id = target.id;
    END IF;
  ELSIF target.request_status = 'declined' AND target.request_updated_at > now() - interval '30 days' THEN
    -- Deleted by the recipient: the requester keeps seeing an open request.
    NULL;
  ELSE
    -- New request, a former friends chat or a request deleted more than 30 days ago.
    IF access = 'none' THEN
      RAISE EXCEPTION USING ERRCODE = 'GRNMA', MESSAGE = 'Messages not allowed';
    END IF;
    IF access = 'request' AND (
      SELECT count(*) FROM public.conversations AS conversation
      WHERE conversation.request_from = input_user_id
        AND conversation.request_started_at > now() - interval '24 hours'
    ) >= 20 THEN
      RAISE EXCEPTION USING ERRCODE = 'GRRLM', MESSAGE = 'Too many message requests';
    END IF;
    UPDATE public.conversations
    SET request_status = CASE WHEN access = 'direct' THEN 'accepted' ELSE 'pending' END,
        request_from = input_user_id,
        request_updated_at = now(),
        request_started_at = now()
    WHERE id = target.id;
  END IF;

  INSERT INTO public.conversation_members (conversation_id, user_id, role)
  VALUES (target.id, pair_low, 'member'), (target.id, pair_high, 'member')
  ON CONFLICT (conversation_id, user_id) DO NOTHING;

  RETURN target.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.community_send_message(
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
  access text;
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
    -- B8: friends, an accepted message request, or the requester's own open request: text
    -- only, at most 3 messages until it is accepted, and only while the recipient allows it.
    IF NOT public.community_are_friends(input_user_id, other_user_id)
       AND target.request_status IS DISTINCT FROM 'accepted' THEN
      IF NOT coalesce(target.request_status IN ('pending', 'declined') AND target.request_from = input_user_id, false) THEN
        RAISE EXCEPTION USING ERRCODE = 'GRNFR', MESSAGE = 'Users are not friends';
      END IF;
      access := public.community_message_access(input_user_id, other_user_id);
      IF access = 'none' THEN
        RAISE EXCEPTION USING ERRCODE = 'GRNMA', MESSAGE = 'Messages not allowed';
      ELSIF access = 'direct' AND target.request_status = 'pending' THEN
        -- The recipient follows the requester by now: the chat counts as accepted.
        UPDATE public.conversations SET request_status = 'accepted', request_updated_at = now() WHERE id = target.id;
      ELSE
        IF input_kind <> 'text' THEN
          RAISE EXCEPTION USING ERRCODE = 'GRNFR', MESSAGE = 'Open message requests are text only';
        END IF;
        -- Serialises concurrent sends into the same request before counting.
        PERFORM 1 FROM public.conversations WHERE id = target.id FOR UPDATE;
        IF public.community_request_text_count(target.id, input_user_id) >= 3 THEN
          RAISE EXCEPTION USING ERRCODE = 'GRRQL', MESSAGE = 'Message request limit reached';
        END IF;
      END IF;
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

CREATE OR REPLACE FUNCTION public.community_send_story_reply(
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
    -- S18b: friends, an accepted request, or the sender's own open request (story replies only).
    IF NOT public.community_are_friends(input_user_id, other_user_id)
       AND target.request_status IS DISTINCT FROM 'accepted'
       AND NOT coalesce(target.request_status IN ('pending', 'declined') AND target.request_from = input_user_id, false) THEN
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

CREATE OR REPLACE FUNCTION public.community_open_story_request(input_user_id uuid, input_other_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pair_low uuid;
  pair_high uuid;
  target public.conversations%ROWTYPE;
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
  IF public.community_are_friends(input_user_id, input_other_id) THEN
    RETURN public.community_get_or_create_direct(input_user_id, input_other_id);
  END IF;

  pair_low := LEAST(input_user_id, input_other_id);
  pair_high := GREATEST(input_user_id, input_other_id);

  INSERT INTO public.conversations (type, created_by, direct_user_low, direct_user_high, request_status, request_from, request_updated_at)
  VALUES ('direct', input_user_id, pair_low, pair_high, 'pending', input_user_id, now())
  ON CONFLICT (direct_user_low, direct_user_high) WHERE type = 'direct' DO NOTHING;

  SELECT conversation.* INTO target
  FROM public.conversations AS conversation
  WHERE conversation.type = 'direct'
    AND conversation.direct_user_low = pair_low
    AND conversation.direct_user_high = pair_high
  FOR UPDATE;

  IF target.request_status = 'declined' AND target.request_from = input_user_id
     AND target.request_updated_at > now() - interval '30 days' THEN
    -- B8: a deleted request stays deleted for 30 days; the requester is not told.
    NULL;
  ELSIF target.request_status IS NULL OR target.request_status = 'declined' THEN
    UPDATE public.conversations
    SET request_status = 'pending', request_from = input_user_id, request_updated_at = now(), request_started_at = now()
    WHERE id = target.id;
  ELSIF target.request_status = 'pending' AND target.request_from <> input_user_id THEN
    UPDATE public.conversations
    SET request_status = 'accepted', request_updated_at = now()
    WHERE id = target.id;
  END IF;

  INSERT INTO public.conversation_members (conversation_id, user_id, role)
  VALUES (target.id, pair_low, 'member'), (target.id, pair_high, 'member')
  ON CONFLICT (conversation_id, user_id) DO NOTHING;

  RETURN target.id;
END;
$$;

REVOKE ALL ON FUNCTION public.community_message_access(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_request_text_count(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_open_message_request(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_message_access(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_request_text_count(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_open_message_request(uuid, uuid) TO service_role;
