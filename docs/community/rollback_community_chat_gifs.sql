-- Rollback of 20261224120000_community_chat_gifs.sql (Community B6, GIFs and stickers).
-- Run before the B5 rollback (rollback_community_voice_messages.sql) if both are rolled back.
-- GIF messages are deleted (old builds only showed "GIF" for them).
BEGIN;

-- Forwarding: photos and recordings are shared as they are (no new check).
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
  photo_ids uuid[];
  recording public.community_message_voice%ROWTYPE;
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

  IF source.deleted_at IS NOT NULL OR source.kind NOT IN ('text', 'video_share', 'post_share', 'image', 'voice') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'This message cannot be forwarded';
  END IF;

  IF source.kind = 'voice' THEN
    SELECT voice.* INTO recording
    FROM public.community_message_voice AS voice
    JOIN public.social_media_uploads AS upload ON upload.id = voice.upload_id
    WHERE voice.message_id = source.id AND upload.status = 'ready';
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'This message cannot be forwarded';
    END IF;
    result := public.community_insert_voice_message(
      input_user_id, input_target_conversation_id, input_client_message_id, recording.upload_id,
      recording.duration_ms, recording.waveform, true
    );
  ELSIF source.kind = 'image' THEN
    SELECT array_agg(image.upload_id ORDER BY image.position) INTO photo_ids
    FROM public.community_message_images AS image
    JOIN public.social_media_uploads AS upload ON upload.id = image.upload_id
    WHERE image.message_id = source.id
      AND upload.status = 'ready'
      AND upload.moderation_status IN ('approved', 'pending_review');
    IF photo_ids IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'This message cannot be forwarded';
    END IF;
    result := public.community_insert_image_message(
      input_user_id, input_target_conversation_id, input_client_message_id, photo_ids, source.body, true
    );
  ELSIF source.kind = 'post_share' THEN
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

-- Message reports keep the photo ids and the recording id, so admins can open them after a recall.
CREATE OR REPLACE FUNCTION public.community_report_add_message_images()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  photo_ids jsonb;
  recording_id uuid;
BEGIN
  IF NEW.target_type = 'message' THEN
    SELECT jsonb_agg(image.upload_id ORDER BY image.position) INTO photo_ids
    FROM public.community_message_images AS image
    WHERE image.message_id = NEW.target_id;
    IF photo_ids IS NOT NULL THEN
      NEW.snapshot := coalesce(NEW.snapshot, '{}'::jsonb) || jsonb_build_object('image_upload_ids', photo_ids);
    END IF;
    SELECT voice.upload_id INTO recording_id
    FROM public.community_message_voice AS voice
    WHERE voice.message_id = NEW.target_id;
    IF recording_id IS NOT NULL THEN
      NEW.snapshot := coalesce(NEW.snapshot, '{}'::jsonb) || jsonb_build_object('voice_upload_id', recording_id);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DELETE FROM public.messages WHERE kind = 'gif';

DROP FUNCTION IF EXISTS public.community_insert_gif_message(uuid, uuid, text, text, text, text, text, text, text, integer, integer, boolean);
DROP TABLE IF EXISTS public.community_message_gifs;

ALTER TABLE public.messages
  DROP CONSTRAINT messages_kind_check,
  ADD CONSTRAINT messages_kind_check CHECK (kind IN ('text', 'video_share', 'system', 'post_share', 'story_reply', 'image', 'voice'));

REVOKE ALL ON FUNCTION public.community_report_add_message_images() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_forward_message(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_forward_message(uuid, uuid, uuid, text) TO service_role;

COMMIT;
