-- Social-Profil V1 (S7): send posts into chats and report posts, comments and stories.
-- Additive only:
--   * public.messages gets an optional post_id and the new kind 'post_share'.
--   * New function public.community_send_post_share (the existing community_send_message
--     stays unchanged, so chats of older app versions keep working exactly as before).
--   * public.content_reports accepts the target types post, comment and story and the
--     resolution action remove_content.
-- Rollback: docs/profile-social/rollback_social_post_shares_reports.sql
-- Requires 20261209120000_social_posts.sql (public.posts).

ALTER TABLE public.messages
  ADD COLUMN post_id uuid REFERENCES public.posts(id) ON DELETE SET NULL;

ALTER TABLE public.messages
  DROP CONSTRAINT messages_kind_check,
  ADD CONSTRAINT messages_kind_check CHECK (kind IN ('text', 'video_share', 'system', 'post_share')),
  ADD CONSTRAINT messages_post_kind_check CHECK (kind = 'post_share' OR post_id IS NULL);

CREATE INDEX messages_post_idx ON public.messages (post_id) WHERE post_id IS NOT NULL;

-- Same rules as community_send_message (membership, friends-only direct chats, blocks,
-- 60 messages per minute, idempotent client ids). The backend checks beforehand that the
-- sender may see the post; recipients only see a preview if they may see it too.
CREATE FUNCTION public.community_send_post_share(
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

REVOKE ALL ON FUNCTION public.community_send_post_share(uuid, uuid, text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_send_post_share(uuid, uuid, text, uuid, text) TO service_role;

-- Reports on social content are written by the backend directly (visibility is checked there).
ALTER TABLE public.content_reports
  DROP CONSTRAINT content_reports_target_type_check,
  ADD CONSTRAINT content_reports_target_type_check
    CHECK (target_type IN ('user', 'message', 'conversation', 'post', 'comment', 'story')),
  DROP CONSTRAINT content_reports_resolution_action_check,
  ADD CONSTRAINT content_reports_resolution_action_check CHECK (
    resolution_action IS NULL
    OR resolution_action IN ('delete_message', 'suspend_user', 'lift_suspension', 'remove_content')
  );
