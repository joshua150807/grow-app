-- Social-Profil V2 (S18b): message requests, so people who are not friends can answer stories.
-- Additive, with changed checks:
--   * public.conversations gets request_status ('pending' | 'accepted' | 'declined') and
--     request_from. NULL means an ordinary chat; nothing changes for those.
--   * public.social_profile_settings gets story_replies ('everyone' | 'following' | 'off'),
--     default 'everyone' for new and existing users (founder, 06.12.2026).
--   * community_send_message and community_send_post_share are replaced with the same
--     signature: friends OR an accepted request. For chats without a request the check is
--     exactly the old one, so older app versions and the production API behave as before.
--   * community_send_story_reply also lets the requester add story replies to an open request.
--   * New: community_open_story_request, community_respond_message_request.
-- Rollback: docs/profile-social/rollback_social_message_requests.sql
-- Requires 20261212120000_social_story_interactions.sql.

ALTER TABLE public.conversations
  ADD COLUMN request_status text,
  ADD COLUMN request_from uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN request_updated_at timestamptz;

ALTER TABLE public.conversations
  ADD CONSTRAINT conversations_request_check CHECK (
    (request_status IS NULL AND request_from IS NULL)
    OR (type = 'direct' AND request_status IN ('pending', 'accepted', 'declined') AND request_from IS NOT NULL)
  );

CREATE INDEX conversations_request_idx ON public.conversations (request_from, request_status)
  WHERE request_status IS NOT NULL;

ALTER TABLE public.social_profile_settings
  ADD COLUMN story_replies text NOT NULL DEFAULT 'everyone',
  ADD CONSTRAINT social_profile_settings_story_replies_check CHECK (story_replies IN ('everyone', 'following', 'off'));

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
    -- S18b: friends, or an accepted message request between the two.
    IF NOT public.community_are_friends(input_user_id, other_user_id)
       AND target.request_status IS DISTINCT FROM 'accepted' THEN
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

CREATE OR REPLACE FUNCTION public.community_send_post_share(
  input_user_id uuid,
  input_conversation_id uuid,
  input_client_message_id text,
  input_post_id uuid,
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
    -- S18b: friends, or an accepted message request between the two.
    IF NOT public.community_are_friends(input_user_id, other_user_id)
       AND target.request_status IS DISTINCT FROM 'accepted' THEN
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

  IF input_post_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.posts WHERE id = input_post_id AND status = 'published'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Post not available';
  END IF;

  INSERT INTO public.messages (conversation_id, sender_id, kind, body, post_id, client_message_id)
  VALUES (input_conversation_id, input_user_id, 'post_share', clean_body, input_post_id, input_client_message_id)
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
       AND NOT coalesce(target.request_status = 'pending' AND target.request_from = input_user_id, false) THEN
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

-- Direct chat for a story reply. Friends get their ordinary chat. Everybody else gets a chat
-- marked as an open request from the sender; a declined or former-friends chat becomes a new
-- request; a request the other person sent first counts as accepted. The backend checks
-- beforehand that the sender may see the story and that the author allows replies.
CREATE FUNCTION public.community_open_story_request(input_user_id uuid, input_other_id uuid)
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

  IF target.request_status IS NULL OR target.request_status = 'declined' THEN
    UPDATE public.conversations
    SET request_status = 'pending', request_from = input_user_id, request_updated_at = now()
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

-- The recipient accepts (ordinary chat, no friendship) or deletes (hidden) an open request.
CREATE FUNCTION public.community_respond_message_request(input_user_id uuid, input_conversation_id uuid, input_accept boolean)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target public.conversations%ROWTYPE;
  next_status text;
BEGIN
  PERFORM public.community_assert_can_act(input_user_id);

  SELECT conversation.* INTO target
  FROM public.conversations AS conversation
  JOIN public.conversation_members AS member
    ON member.conversation_id = conversation.id
   AND member.user_id = input_user_id
   AND member.left_at IS NULL
  WHERE conversation.id = input_conversation_id
    AND conversation.request_status = 'pending'
    AND conversation.request_from <> input_user_id
  FOR UPDATE OF conversation;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Message request not found';
  END IF;

  next_status := CASE WHEN input_accept THEN 'accepted' ELSE 'declined' END;
  UPDATE public.conversations
  SET request_status = next_status, request_updated_at = now()
  WHERE id = target.id;

  IF input_accept THEN
    UPDATE public.conversation_members
    SET last_read_message_id = target.last_message_id, last_read_at = now()
    WHERE conversation_id = target.id AND user_id = input_user_id;
  END IF;

  RETURN next_status;
END;
$$;

REVOKE ALL ON FUNCTION public.community_open_story_request(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_respond_message_request(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_open_story_request(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_respond_message_request(uuid, uuid, boolean) TO service_role;
