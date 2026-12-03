-- Community V1 push notifications (T7): Expo push tokens per device.
-- Additive only. Tokens are never readable by clients; the backend stores them via
-- service_role RPCs and sends pushes through the Expo Push API.

CREATE TABLE public.push_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token text NOT NULL,
  platform text NOT NULL,
  app_version text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT push_tokens_token_key UNIQUE (token),
  CONSTRAINT push_tokens_token_check CHECK (
    char_length(token) <= 200 AND token ~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$'
  ),
  CONSTRAINT push_tokens_platform_check CHECK (platform IN ('ios', 'android')),
  CONSTRAINT push_tokens_app_version_check CHECK (app_version IS NULL OR char_length(app_version) <= 20)
);

CREATE INDEX push_tokens_user_idx ON public.push_tokens (user_id);

ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.push_tokens FROM anon, authenticated;
GRANT ALL ON TABLE public.push_tokens TO service_role;

-- A device token belongs to whoever is logged in on that device now.
CREATE FUNCTION public.community_upsert_push_token(
  input_user_id uuid,
  input_token text,
  input_platform text,
  input_app_version text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  user_token_count integer;
BEGIN
  IF input_user_id IS NULL OR input_token IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid push token';
  END IF;

  INSERT INTO public.push_tokens (user_id, token, platform, app_version)
  VALUES (input_user_id, input_token, input_platform, nullif(input_app_version, ''))
  ON CONFLICT (token) DO UPDATE
  SET user_id = EXCLUDED.user_id,
      platform = EXCLUDED.platform,
      app_version = EXCLUDED.app_version,
      last_seen_at = now();

  -- Keep at most 10 devices per user (oldest first out).
  SELECT count(*) INTO user_token_count FROM public.push_tokens WHERE user_id = input_user_id;
  IF user_token_count > 10 THEN
    DELETE FROM public.push_tokens
    WHERE id IN (
      SELECT id FROM public.push_tokens
      WHERE user_id = input_user_id
      ORDER BY last_seen_at ASC, id ASC
      LIMIT user_token_count - 10
    );
  END IF;
END;
$$;

CREATE FUNCTION public.community_delete_push_token(input_user_id uuid, input_token text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.push_tokens WHERE user_id = input_user_id AND token = input_token;
$$;

-- Cleanup for tokens Expo reports as DeviceNotRegistered.
CREATE FUNCTION public.community_delete_push_tokens_by_value(input_tokens text[])
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH deleted AS (
    DELETE FROM public.push_tokens WHERE token = ANY(coalesce(input_tokens, '{}')) RETURNING 1
  )
  SELECT count(*)::integer FROM deleted;
$$;

REVOKE ALL ON FUNCTION public.community_upsert_push_token(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_delete_push_token(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_delete_push_tokens_by_value(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_upsert_push_token(uuid, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_delete_push_token(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_delete_push_tokens_by_value(text[]) TO service_role;
