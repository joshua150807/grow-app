-- Rollback for supabase/migrations/20261222120000_community_chat_images.sql (Community B4).
-- Deploy the previous backend first. Photo messages and chat uploads are deleted; forwarding
-- and editing go back to the B2b rules. Run before rollback_community_chat_states.sql.
BEGIN;

DROP TRIGGER IF EXISTS content_reports_add_message_images ON public.content_reports;
DROP FUNCTION IF EXISTS public.community_report_add_message_images();
DROP FUNCTION IF EXISTS public.community_send_images(uuid, uuid, text, uuid[], text);
DROP FUNCTION IF EXISTS public.community_insert_image_message(uuid, uuid, text, uuid[], text, boolean);

CREATE OR REPLACE FUNCTION public.community_forward_message(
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

CREATE OR REPLACE FUNCTION public.community_edit_message(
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

REVOKE ALL ON FUNCTION public.community_forward_message(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_edit_message(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_forward_message(uuid, uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_edit_message(uuid, uuid, uuid, text) TO service_role;

DELETE FROM public.messages WHERE kind = 'image';
DROP TABLE IF EXISTS public.community_message_images;

ALTER TABLE public.messages
  DROP CONSTRAINT messages_kind_check,
  ADD CONSTRAINT messages_kind_check CHECK (kind IN ('text', 'video_share', 'system', 'post_share', 'story_reply'));

-- The R2 files of chat photos (social/<owner>/...) stay until the owner's account is deleted;
-- remove them by hand if needed before running this.
DELETE FROM public.moderation_checks
WHERE target_type = 'media_upload' AND target_id IN (SELECT id FROM public.social_media_uploads WHERE purpose = 'chat');
DELETE FROM public.social_media_uploads WHERE purpose = 'chat';
ALTER TABLE public.social_media_uploads
  DROP CONSTRAINT social_media_uploads_purpose_check,
  ADD CONSTRAINT social_media_uploads_purpose_check CHECK (purpose IN ('post', 'story'));

COMMIT;
