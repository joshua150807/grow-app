-- Community B4: photos and albums in chats (docs/community/b4-plan.md).
--
-- Purely additive for old builds:
-- * messages.kind may now be 'image'. body holds the optional caption. Old builds read unknown
--   kinds as text; the backend sends them the caption or "📷 Foto" as body.
-- * Backend-only table community_message_images (RLS on, no client policy): up to 10 checked
--   uploads per message, in album order. The files stay in the private R2 bucket; the backend
--   hands out short-lived read URLs to chat members only.
-- * social_media_uploads.purpose may now be 'chat'. Uploads go through the existing checks
--   (signature, re-encoding without metadata, AI moderation). 'blocked' uploads cannot be sent;
--   'pending_review' ones are delivered blurred and wait in the admin queue.
-- * A message report keeps the photo ids in its snapshot, so admins still see reported photos.
--
-- Rollback: docs/community/rollback_community_chat_images.sql

ALTER TABLE public.social_media_uploads
  DROP CONSTRAINT social_media_uploads_purpose_check,
  ADD CONSTRAINT social_media_uploads_purpose_check CHECK (purpose IN ('post', 'story', 'chat'));

ALTER TABLE public.messages
  DROP CONSTRAINT messages_kind_check,
  ADD CONSTRAINT messages_kind_check CHECK (kind IN ('text', 'video_share', 'system', 'post_share', 'story_reply', 'image'));

CREATE TABLE public.community_message_images (
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  position smallint NOT NULL,
  upload_id uuid NOT NULL REFERENCES public.social_media_uploads(id) ON DELETE CASCADE,
  PRIMARY KEY (message_id, position),
  CONSTRAINT community_message_images_position_check CHECK (position BETWEEN 0 AND 9),
  CONSTRAINT community_message_images_unique_upload UNIQUE (message_id, upload_id)
);

CREATE INDEX community_message_images_upload_idx ON public.community_message_images (upload_id);

ALTER TABLE public.community_message_images ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.community_message_images FROM anon, authenticated;
GRANT ALL ON TABLE public.community_message_images TO service_role;

COMMENT ON TABLE public.community_message_images IS
  'Photos of chat image messages (album order). Backend only.';

-- Internal: same rules as community_send_message (membership, friends or accepted request,
-- blocks, suspension, 60 messages per minute, idempotent client ids), then the album rows.
-- Callers check the uploads.
CREATE FUNCTION public.community_insert_image_message(
  input_user_id uuid,
  input_conversation_id uuid,
  input_client_message_id text,
  input_upload_ids uuid[],
  input_caption text,
  input_forwarded boolean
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
  clean_caption text;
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
    -- Open message requests cannot carry photos: friends or an accepted request only.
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

  IF input_upload_ids IS NULL OR cardinality(input_upload_ids) NOT BETWEEN 1 AND 10
     OR cardinality(input_upload_ids) <> (SELECT count(DISTINCT id) FROM unnest(input_upload_ids) AS id) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Between 1 and 10 different photos';
  END IF;

  clean_caption := nullif(btrim(coalesce(input_caption, '')), '');
  IF clean_caption IS NOT NULL AND char_length(clean_caption) > 1000 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Caption too long';
  END IF;

  INSERT INTO public.messages (conversation_id, sender_id, kind, body, client_message_id, forwarded)
  VALUES (input_conversation_id, input_user_id, 'image', clean_caption, input_client_message_id, coalesce(input_forwarded, false))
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

  INSERT INTO public.community_message_images (message_id, position, upload_id)
  SELECT new_message_id, (item.ordinality - 1)::smallint, item.id
  FROM unnest(input_upload_ids) WITH ORDINALITY AS item(id, ordinality);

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

-- Sends an album of the caller's own checked chat uploads. Every upload must be ready, not
-- blocked by the check and not used in another message yet (GRIMG otherwise).
CREATE FUNCTION public.community_send_images(
  input_user_id uuid,
  input_conversation_id uuid,
  input_client_message_id text,
  input_upload_ids uuid[],
  input_caption text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  replay public.messages%ROWTYPE;
  usable int;
  result jsonb;
BEGIN
  -- A replay of an earlier send skips the upload checks (the uploads are attached by now).
  SELECT * INTO replay FROM public.messages
  WHERE sender_id = input_user_id AND client_message_id = input_client_message_id;
  IF FOUND THEN
    RETURN public.community_insert_image_message(
      input_user_id, input_conversation_id, input_client_message_id, input_upload_ids, input_caption, false
    );
  END IF;

  -- Lock the uploads so two sends cannot attach the same photo.
  PERFORM 1 FROM public.social_media_uploads
  WHERE id = ANY(coalesce(input_upload_ids, '{}'))
  ORDER BY id
  FOR UPDATE;

  SELECT count(*)::int INTO usable
  FROM public.social_media_uploads AS upload
  WHERE upload.id = ANY(coalesce(input_upload_ids, '{}'))
    AND upload.owner_id = input_user_id
    AND upload.purpose = 'chat'
    AND upload.kind = 'image'
    AND upload.status = 'ready'
    AND upload.moderation_status IN ('approved', 'pending_review')
    AND upload.attached_at IS NULL;

  IF usable <> coalesce(cardinality(input_upload_ids), 0) THEN
    RAISE EXCEPTION USING ERRCODE = 'GRIMG', MESSAGE = 'Photo not usable';
  END IF;

  result := public.community_insert_image_message(
    input_user_id, input_conversation_id, input_client_message_id, input_upload_ids, input_caption, false
  );

  IF (result ->> 'inserted')::boolean THEN
    UPDATE public.social_media_uploads SET attached_at = now()
    WHERE id = ANY(input_upload_ids);
  END IF;

  RETURN result;
END;
$$;

-- Forwarding: photos are shared as they are (no new check); removed or blocked ones are left out.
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

-- Captions can be edited like text (15 minutes, earlier version kept for moderation).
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
  IF target.kind NOT IN ('text', 'image') OR target.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'This message cannot be edited';
  END IF;
  IF target.created_at < clock_timestamp() - interval '15 minutes' THEN
    RAISE EXCEPTION USING ERRCODE = 'GREDT', MESSAGE = 'Edit window is over';
  END IF;

  clean_body := nullif(btrim(coalesce(input_body, '')), '');
  IF clean_body IS NULL OR char_length(clean_body) > (CASE WHEN target.kind = 'image' THEN 1000 ELSE 2000 END) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid message body';
  END IF;

  IF clean_body IS NOT DISTINCT FROM target.body THEN
    RETURN jsonb_build_object('changed', false);
  END IF;

  INSERT INTO public.community_message_edits (message_id, previous_body)
  VALUES (target.id, coalesce(target.body, ''));

  UPDATE public.messages
  SET body = clean_body, edited_at = now(), updated_at = clock_timestamp()
  WHERE id = target.id;

  RETURN jsonb_build_object('changed', true);
END;
$$;

-- Message reports keep the photo ids, so admins can open reported photos after a recall.
CREATE FUNCTION public.community_report_add_message_images()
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

CREATE TRIGGER content_reports_add_message_images
BEFORE INSERT ON public.content_reports
FOR EACH ROW EXECUTE FUNCTION public.community_report_add_message_images();

REVOKE ALL ON FUNCTION public.community_report_add_message_images() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_insert_image_message(uuid, uuid, text, uuid[], text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_send_images(uuid, uuid, text, uuid[], text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_forward_message(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_edit_message(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_send_images(uuid, uuid, text, uuid[], text) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_forward_message(uuid, uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_edit_message(uuid, uuid, uuid, text) TO service_role;
