-- Social-Profil V1 (S1/S3): follows and profile privacy.
-- Additive only: two new backend-only tables, social_* functions and one trigger on
-- public.user_blocks (a block removes follows in both directions). Existing tables and data
-- are not changed. Rollback: docs/profile-social/rollback_social_follows.sql
--
-- Backend-only (docs/architecture-security-review-notes.md): RLS on, no client policies,
-- no grants to anon/authenticated. The API calls the functions directly over Postgres.
--
-- Custom SQLSTATEs (mapped in apps/api/src/modules/community/communityErrors.ts):
--   GRRLM follow caps reached · GRTOS guidelines not accepted · GRSUS suspended

CREATE TABLE public.social_profile_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  -- No row means private: every profile starts private (decision 06.12.2026).
  is_private boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.follows (
  follower_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  followee_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  PRIMARY KEY (follower_id, followee_id),
  CONSTRAINT follows_not_self_check CHECK (follower_id <> followee_id),
  CONSTRAINT follows_status_check CHECK (status IN ('pending', 'accepted'))
);

-- Followers of a profile and incoming requests, newest first.
CREATE INDEX follows_followee_status_created_idx
  ON public.follows (followee_id, status, created_at DESC, follower_id DESC);
-- Who a profile follows, newest first; also serves the per-user caps.
CREATE INDEX follows_follower_status_created_idx
  ON public.follows (follower_id, status, created_at DESC, followee_id DESC);

ALTER TABLE public.social_profile_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.social_profile_settings FROM anon, authenticated;
REVOKE ALL ON TABLE public.follows FROM anon, authenticated;
GRANT ALL ON TABLE public.social_profile_settings TO service_role;
GRANT ALL ON TABLE public.follows TO service_role;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.social_is_private(input_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(
    (SELECT settings.is_private FROM public.social_profile_settings AS settings WHERE settings.user_id = input_user_id),
    true
  )
$$;

-- ---------------------------------------------------------------------------
-- RPCs (backend only)
-- ---------------------------------------------------------------------------

-- Follow a profile. Public profiles are followed at once, private ones get a request.
-- Idempotent: an existing follow or request is returned unchanged.
CREATE FUNCTION public.social_follow(input_user_id uuid, input_target_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_status text;
  next_status text;
BEGIN
  PERFORM public.community_assert_can_act(input_user_id);

  IF input_target_id IS NULL OR input_target_id = input_user_id THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid follow target';
  END IF;
  -- A block in either direction looks exactly like an unknown user.
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = input_target_id)
     OR public.community_users_blocked(input_user_id, input_target_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'User not found';
  END IF;

  SELECT status INTO current_status
  FROM public.follows
  WHERE follower_id = input_user_id AND followee_id = input_target_id;
  IF FOUND THEN
    RETURN jsonb_build_object('status', current_status);
  END IF;

  IF (SELECT count(*) FROM public.follows WHERE follower_id = input_user_id) >= 7500 THEN
    RAISE EXCEPTION USING ERRCODE = 'GRRLM', MESSAGE = 'Too many follows';
  END IF;

  IF public.social_is_private(input_target_id) THEN
    IF (
      SELECT count(*) FROM public.follows
      WHERE follower_id = input_user_id AND status = 'pending'
    ) >= 200 THEN
      RAISE EXCEPTION USING ERRCODE = 'GRRLM', MESSAGE = 'Too many pending follow requests';
    END IF;
    next_status := 'pending';
  ELSE
    next_status := 'accepted';
  END IF;

  INSERT INTO public.follows (follower_id, followee_id, status, responded_at)
  VALUES (
    input_user_id,
    input_target_id,
    next_status,
    CASE WHEN next_status = 'accepted' THEN now() END
  )
  ON CONFLICT (follower_id, followee_id) DO NOTHING;

  SELECT status INTO current_status
  FROM public.follows
  WHERE follower_id = input_user_id AND followee_id = input_target_id;

  RETURN jsonb_build_object('status', current_status);
END;
$$;

-- Unfollow or withdraw a request. Idempotent.
CREATE FUNCTION public.social_unfollow(input_user_id uuid, input_target_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF input_user_id IS NULL OR input_target_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid unfollow target';
  END IF;

  DELETE FROM public.follows
  WHERE follower_id = input_user_id AND followee_id = input_target_id;
END;
$$;

CREATE FUNCTION public.social_respond_follow_request(
  input_user_id uuid,
  input_follower_id uuid,
  input_accept boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF input_user_id IS NULL OR input_follower_id IS NULL OR input_accept IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid follow request response';
  END IF;

  PERFORM 1
  FROM public.follows
  WHERE follower_id = input_follower_id
    AND followee_id = input_user_id
    AND status = 'pending'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Follow request not found';
  END IF;

  IF input_accept THEN
    PERFORM public.community_assert_can_act(input_user_id);
    IF public.community_users_blocked(input_user_id, input_follower_id) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Follow request not found';
    END IF;

    UPDATE public.follows
    SET status = 'accepted', responded_at = now()
    WHERE follower_id = input_follower_id AND followee_id = input_user_id;

    RETURN jsonb_build_object('status', 'accepted');
  END IF;

  DELETE FROM public.follows
  WHERE follower_id = input_follower_id AND followee_id = input_user_id;
  RETURN jsonb_build_object('status', 'declined');
END;
$$;

-- Remove someone from my followers. Self-protection, so no consent check.
CREATE FUNCTION public.social_remove_follower(input_user_id uuid, input_follower_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF input_user_id IS NULL OR input_follower_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid follower';
  END IF;

  DELETE FROM public.follows
  WHERE follower_id = input_follower_id
    AND followee_id = input_user_id
    AND status = 'accepted';

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Follower not found';
  END IF;
END;
$$;

-- Switch between public and private. Going public accepts all open requests (as on other
-- platforms), so nobody stays stuck in "requested".
CREATE FUNCTION public.social_set_privacy(input_user_id uuid, input_is_private boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  accepted_count integer := 0;
BEGIN
  IF input_user_id IS NULL OR input_is_private IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid privacy setting';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = input_user_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'User not found';
  END IF;

  INSERT INTO public.social_profile_settings (user_id, is_private, updated_at)
  VALUES (input_user_id, input_is_private, now())
  ON CONFLICT (user_id) DO UPDATE
  SET is_private = EXCLUDED.is_private,
      updated_at = EXCLUDED.updated_at;

  IF NOT input_is_private THEN
    UPDATE public.follows
    SET status = 'accepted', responded_at = now()
    WHERE followee_id = input_user_id AND status = 'pending';
    GET DIAGNOSTICS accepted_count = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object('is_private', input_is_private, 'accepted_requests', accepted_count);
END;
$$;

-- A block (community_block_user or any other insert) removes follows in both directions.
CREATE FUNCTION public.social_remove_follows_on_block()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.follows
  WHERE (follower_id = NEW.blocker_id AND followee_id = NEW.blocked_id)
     OR (follower_id = NEW.blocked_id AND followee_id = NEW.blocker_id);
  RETURN NULL;
END;
$$;

CREATE TRIGGER social_remove_follows_on_block
  AFTER INSERT ON public.user_blocks
  FOR EACH ROW
  EXECUTE FUNCTION public.social_remove_follows_on_block();

REVOKE ALL ON FUNCTION public.social_is_private(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.social_follow(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.social_unfollow(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.social_respond_follow_request(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.social_remove_follower(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.social_set_privacy(uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.social_remove_follows_on_block() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.social_is_private(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.social_follow(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.social_unfollow(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.social_respond_follow_request(uuid, uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.social_remove_follower(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.social_set_privacy(uuid, boolean) TO service_role;
