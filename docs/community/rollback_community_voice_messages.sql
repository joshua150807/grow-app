-- Rollback for supabase/migrations/20261223120000_community_voice_messages.sql (Community B5).
-- Deploy the previous backend first. Voice messages and audio uploads are deleted; forwarding
-- and report snapshots go back to the B4 rules. Run before rollback_community_chat_images.sql.
BEGIN;

DROP FUNCTION IF EXISTS public.community_mark_voice_played(uuid, uuid, uuid);
DROP FUNCTION IF EXISTS public.community_send_voice(uuid, uuid, text, uuid, smallint[]);
DROP FUNCTION IF EXISTS public.community_insert_voice_message(uuid, uuid, text, uuid, integer, smallint[], boolean);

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

  IF source.deleted_at IS NOT NULL OR source.kind NOT IN ('text', 'video_share', 'post_share', 'image') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'This message cannot be forwarded';
  END IF;

  IF source.kind = 'image' THEN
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

CREATE OR REPLACE FUNCTION public.community_report_add_message_images()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  photo_ids jsonb;
BEGIN
  IF NEW.target_type = 'message' THEN
    SELECT jsonb_agg(image.upload_id ORDER BY image.position) INTO photo_ids
    FROM public.community_message_images AS image
    WHERE image.message_id = NEW.target_id;
    IF photo_ids IS NOT NULL THEN
      NEW.snapshot := coalesce(NEW.snapshot, '{}'::jsonb) || jsonb_build_object('image_upload_ids', photo_ids);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.community_forward_message(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_report_add_message_images() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_forward_message(uuid, uuid, uuid, text) TO service_role;

DELETE FROM public.messages WHERE kind = 'voice';
DROP TABLE IF EXISTS public.community_voice_plays;
DROP TABLE IF EXISTS public.community_message_voice;

ALTER TABLE public.messages
  DROP CONSTRAINT messages_kind_check,
  ADD CONSTRAINT messages_kind_check CHECK (kind IN ('text', 'video_share', 'system', 'post_share', 'story_reply', 'image'));

-- The R2 files of recordings (social/<owner>/...) stay until the owner's account is deleted;
-- remove them by hand if needed before running this.
DELETE FROM public.moderation_checks
WHERE target_type = 'media_upload' AND target_id IN (SELECT id FROM public.social_media_uploads WHERE kind = 'audio');
DELETE FROM public.social_media_uploads WHERE kind = 'audio';
ALTER TABLE public.social_media_uploads
  DROP CONSTRAINT social_media_uploads_audio_check,
  DROP CONSTRAINT social_media_uploads_kind_check,
  ADD CONSTRAINT social_media_uploads_kind_check CHECK (kind IN ('image', 'video')),
  DROP CONSTRAINT social_media_uploads_content_type_check,
  ADD CONSTRAINT social_media_uploads_content_type_check CHECK (
    content_type IN ('image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime')
  );

COMMIT;
