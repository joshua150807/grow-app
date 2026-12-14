-- Community B5: voice messages (docs/community/b5-plan.md).
--
-- Purely additive for old builds:
-- * messages.kind may now be 'voice' (body stays NULL). Old builds read unknown kinds as text;
--   the backend sends them "🎤 Sprachnachricht (0:12)" as body.
-- * social_media_uploads accepts audio (audio/mp4, M4A) for the purpose 'chat' only. The backend
--   checks the container (sound track, no video), reads the duration from the file (at most
--   10 minutes) and removes metadata. There is no automatic content check (decided 10.12.):
--   voice uploads stay moderation_status 'unchecked'.
-- * Backend-only tables (RLS on, no client policy): community_message_voice (one recording per
--   message, duration, waveform) and community_voice_plays ("angehört").
-- * A message report keeps the recording id in its snapshot, so admins can still listen to it.
--
-- Rollback: docs/community/rollback_community_voice_messages.sql

ALTER TABLE public.social_media_uploads
  DROP CONSTRAINT social_media_uploads_kind_check,
  ADD CONSTRAINT social_media_uploads_kind_check CHECK (kind IN ('image', 'video', 'audio')),
  DROP CONSTRAINT social_media_uploads_content_type_check,
  ADD CONSTRAINT social_media_uploads_content_type_check CHECK (
    content_type IN ('image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'audio/mp4')
  ),
  ADD CONSTRAINT social_media_uploads_audio_check CHECK (
    (kind = 'audio') = (content_type LIKE 'audio/%') AND (kind <> 'audio' OR purpose = 'chat')
  );

ALTER TABLE public.messages
  DROP CONSTRAINT messages_kind_check,
  ADD CONSTRAINT messages_kind_check CHECK (kind IN ('text', 'video_share', 'system', 'post_share', 'story_reply', 'image', 'voice'));

CREATE TABLE public.community_message_voice (
  message_id uuid PRIMARY KEY REFERENCES public.messages(id) ON DELETE CASCADE,
  upload_id uuid NOT NULL REFERENCES public.social_media_uploads(id) ON DELETE CASCADE,
  duration_ms integer NOT NULL,
  waveform smallint[] NOT NULL DEFAULT '{}',
  CONSTRAINT community_message_voice_duration_check CHECK (duration_ms BETWEEN 1 AND 601000),
  CONSTRAINT community_message_voice_waveform_check CHECK (cardinality(waveform) <= 64)
);

CREATE INDEX community_message_voice_upload_idx ON public.community_message_voice (upload_id);

CREATE TABLE public.community_voice_plays (
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  played_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id)
);

ALTER TABLE public.community_message_voice ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_voice_plays ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.community_message_voice, public.community_voice_plays FROM anon, authenticated;
GRANT ALL ON TABLE public.community_message_voice, public.community_voice_plays TO service_role;

COMMENT ON TABLE public.community_message_voice IS 'Recording of a chat voice message (duration, waveform). Backend only.';
COMMENT ON TABLE public.community_voice_plays IS 'Who played a voice message ("angehört"). Backend only.';

-- Internal: same rules as community_send_message (membership, friends or accepted request,
-- blocks, suspension, 60 messages per minute, idempotent client ids), then the recording row.
-- Callers check the upload.
CREATE FUNCTION public.community_insert_voice_message(
  input_user_id uuid,
  input_conversation_id uuid,
  input_client_message_id text,
  input_upload_id uuid,
  input_duration_ms integer,
  input_waveform smallint[],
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
    -- Open message requests cannot carry recordings: friends or an accepted request only.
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

  IF input_duration_ms IS NULL OR input_duration_ms NOT BETWEEN 1 AND 601000 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid duration';
  END IF;
  IF cardinality(coalesce(input_waveform, '{}')) > 64
     OR EXISTS (SELECT 1 FROM unnest(coalesce(input_waveform, '{}')) AS level WHERE level NOT BETWEEN 0 AND 100) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid waveform';
  END IF;

  INSERT INTO public.messages (conversation_id, sender_id, kind, body, client_message_id, forwarded)
  VALUES (input_conversation_id, input_user_id, 'voice', NULL, input_client_message_id, coalesce(input_forwarded, false))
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

  INSERT INTO public.community_message_voice (message_id, upload_id, duration_ms, waveform)
  VALUES (new_message_id, input_upload_id, input_duration_ms, coalesce(input_waveform, '{}'));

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

-- Sends the caller's own finished recording. The upload must be audio for a chat, ready, with a
-- duration read from the file, and not used in another message yet (GRAUD otherwise).
CREATE FUNCTION public.community_send_voice(
  input_user_id uuid,
  input_conversation_id uuid,
  input_client_message_id text,
  input_upload_id uuid,
  input_waveform smallint[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  recording public.social_media_uploads%ROWTYPE;
  result jsonb;
BEGIN
  -- A replay of an earlier send skips the upload checks (the upload is attached by now).
  IF EXISTS (
    SELECT 1 FROM public.messages
    WHERE sender_id = input_user_id AND client_message_id = input_client_message_id
  ) THEN
    RETURN public.community_insert_voice_message(
      input_user_id, input_conversation_id, input_client_message_id, input_upload_id, 1, NULL, false
    );
  END IF;

  -- Lock the upload so two sends cannot attach the same recording.
  SELECT * INTO recording FROM public.social_media_uploads WHERE id = input_upload_id FOR UPDATE;

  IF NOT FOUND
     OR recording.owner_id <> input_user_id
     OR recording.purpose <> 'chat'
     OR recording.kind <> 'audio'
     OR recording.status <> 'ready'
     OR recording.duration_ms IS NULL
     OR recording.attached_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'GRAUD', MESSAGE = 'Recording not usable';
  END IF;

  result := public.community_insert_voice_message(
    input_user_id, input_conversation_id, input_client_message_id, input_upload_id,
    recording.duration_ms, input_waveform, false
  );

  IF (result ->> 'inserted')::boolean THEN
    UPDATE public.social_media_uploads SET attached_at = now() WHERE id = input_upload_id;
  END IF;

  RETURN result;
END;
$$;

-- "Angehört": recipients mark a voice message as played once. Moves updated_at so the sender's
-- app picks the change up through the changes sync.
CREATE FUNCTION public.community_mark_voice_played(
  input_user_id uuid,
  input_conversation_id uuid,
  input_message_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target public.messages%ROWTYPE;
  inserted_count int;
BEGIN
  SELECT message.* INTO target
  FROM public.messages AS message
  JOIN public.conversation_members AS member
    ON member.conversation_id = message.conversation_id
   AND member.user_id = input_user_id
   AND member.left_at IS NULL
  WHERE message.id = input_message_id AND message.conversation_id = input_conversation_id;

  IF NOT FOUND OR target.kind <> 'voice' OR target.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Message not found';
  END IF;

  IF target.sender_id = input_user_id THEN
    RETURN jsonb_build_object('changed', false);
  END IF;

  INSERT INTO public.community_voice_plays (message_id, user_id)
  VALUES (target.id, input_user_id)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted_count = ROW_COUNT;

  IF inserted_count > 0 THEN
    UPDATE public.messages SET updated_at = clock_timestamp() WHERE id = target.id;
  END IF;

  RETURN jsonb_build_object('changed', inserted_count > 0);
END;
$$;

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

REVOKE ALL ON FUNCTION public.community_report_add_message_images() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_insert_voice_message(uuid, uuid, text, uuid, integer, smallint[], boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_send_voice(uuid, uuid, text, uuid, smallint[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_mark_voice_played(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_forward_message(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_send_voice(uuid, uuid, text, uuid, smallint[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_mark_voice_played(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_forward_message(uuid, uuid, uuid, text) TO service_role;
