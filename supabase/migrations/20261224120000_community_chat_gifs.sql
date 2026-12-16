-- Community B6: GIFs and stickers in chats (docs/community/b6-plan.md).
--
-- Purely additive for old builds:
-- * messages.kind may now be 'gif'. The body holds "GIF" or "Sticker": old builds read unknown
--   kinds as text and show it; chat list, push, quotes and pins use it as they are.
-- * Backend-only table community_message_gifs (RLS on, no client policy): one GIPHY item per
--   message. The app only sends a GIPHY id; the backend loads the item from GIPHY itself (fixed
--   content rating) and passes the links in, so clients cannot inject other links. Links must
--   point at GIPHY's media hosts.
-- * A message report keeps the GIF link in its snapshot.
--
-- Rollback: docs/community/rollback_community_chat_gifs.sql

ALTER TABLE public.messages
  DROP CONSTRAINT messages_kind_check,
  ADD CONSTRAINT messages_kind_check CHECK (kind IN ('text', 'video_share', 'system', 'post_share', 'story_reply', 'image', 'voice', 'gif'));

CREATE TABLE public.community_message_gifs (
  message_id uuid PRIMARY KEY REFERENCES public.messages(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'giphy',
  gif_id text NOT NULL,
  media_type text NOT NULL,
  title text,
  url text NOT NULL,
  preview_url text NOT NULL,
  large_url text NOT NULL,
  width integer NOT NULL,
  height integer NOT NULL,
  CONSTRAINT community_message_gifs_provider_check CHECK (provider = 'giphy'),
  CONSTRAINT community_message_gifs_id_check CHECK (gif_id ~ '^[A-Za-z0-9]{1,64}$'),
  CONSTRAINT community_message_gifs_type_check CHECK (media_type IN ('gif', 'sticker')),
  CONSTRAINT community_message_gifs_title_check CHECK (title IS NULL OR char_length(title) <= 200),
  CONSTRAINT community_message_gifs_url_check CHECK (
    url ~ '^https://(media[0-9]*|i)\.giphy\.com/'
    AND preview_url ~ '^https://(media[0-9]*|i)\.giphy\.com/'
    AND large_url ~ '^https://(media[0-9]*|i)\.giphy\.com/'
    AND char_length(url) <= 600 AND char_length(preview_url) <= 600 AND char_length(large_url) <= 600
  ),
  CONSTRAINT community_message_gifs_size_check CHECK (width BETWEEN 1 AND 4096 AND height BETWEEN 1 AND 4096)
);

ALTER TABLE public.community_message_gifs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.community_message_gifs FROM anon, authenticated;
GRANT ALL ON TABLE public.community_message_gifs TO service_role;

COMMENT ON TABLE public.community_message_gifs IS 'GIPHY GIF or sticker of a chat message (links, size). Backend only.';

-- Same rules as community_send_message (membership, friends or accepted request, blocks,
-- suspension, 60 messages per minute, idempotent client ids), then the GIF row. The backend has
-- loaded the item from GIPHY with the fixed content rating.
CREATE FUNCTION public.community_insert_gif_message(
  input_user_id uuid,
  input_conversation_id uuid,
  input_client_message_id text,
  input_gif_id text,
  input_media_type text,
  input_title text,
  input_url text,
  input_preview_url text,
  input_large_url text,
  input_width integer,
  input_height integer,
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
    -- Open message requests stay text only: friends or an accepted request.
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

  INSERT INTO public.messages (conversation_id, sender_id, kind, body, client_message_id, forwarded)
  VALUES (
    input_conversation_id, input_user_id, 'gif',
    CASE WHEN input_media_type = 'sticker' THEN 'Sticker' ELSE 'GIF' END,
    input_client_message_id, coalesce(input_forwarded, false)
  )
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

  -- Check constraints reject foreign links or bad sizes (22023 for the backend).
  BEGIN
    INSERT INTO public.community_message_gifs
      (message_id, gif_id, media_type, title, url, preview_url, large_url, width, height)
    VALUES
      (new_message_id, input_gif_id, input_media_type, nullif(left(input_title, 200), ''), input_url,
       input_preview_url, input_large_url, input_width, input_height);
  EXCEPTION WHEN check_violation OR not_null_violation THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid GIF';
  END;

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

-- Forwarding: photos, recordings and GIFs are shared as they are (no new check).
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
  animation public.community_message_gifs%ROWTYPE;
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

  IF source.deleted_at IS NOT NULL OR source.kind NOT IN ('text', 'video_share', 'post_share', 'image', 'voice', 'gif') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'This message cannot be forwarded';
  END IF;

  IF source.kind = 'gif' THEN
    SELECT gif.* INTO animation FROM public.community_message_gifs AS gif WHERE gif.message_id = source.id;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'This message cannot be forwarded';
    END IF;
    result := public.community_insert_gif_message(
      input_user_id, input_target_conversation_id, input_client_message_id, animation.gif_id, animation.media_type,
      animation.title, animation.url, animation.preview_url, animation.large_url, animation.width, animation.height, true
    );
  ELSIF source.kind = 'voice' THEN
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

-- Message reports keep the photo ids, the recording id and the GIF link, so admins can open them after a recall.
CREATE OR REPLACE FUNCTION public.community_report_add_message_images()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  photo_ids jsonb;
  recording_id uuid;
  animation_url text;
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
    SELECT gif.url INTO animation_url
    FROM public.community_message_gifs AS gif
    WHERE gif.message_id = NEW.target_id;
    IF animation_url IS NOT NULL THEN
      NEW.snapshot := coalesce(NEW.snapshot, '{}'::jsonb) || jsonb_build_object('gif_url', animation_url);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.community_report_add_message_images() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_insert_gif_message(uuid, uuid, text, text, text, text, text, text, text, integer, integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_forward_message(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_insert_gif_message(uuid, uuid, text, text, text, text, text, text, text, integer, integer, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_forward_message(uuid, uuid, uuid, text) TO service_role;
