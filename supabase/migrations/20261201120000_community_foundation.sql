-- Community V1 foundation (T2): guidelines consent, suspensions, friendships, blocks.
-- Additive only. Clients may SELECT their own rows; every write goes through the backend
-- (service_role) via SECURITY DEFINER RPCs that enforce the business rules.
--
-- Custom SQLSTATEs (mapped in apps/api/src/modules/community/communityErrors.ts):
--   GRNFR not friends · GRBLK blocked · GRRLM database rate cap
--   GRTOS guidelines not accepted · GRSUS community access suspended

-- Case-insensitive username prefix search (LIKE 'abc%' can use text_pattern_ops).
CREATE INDEX IF NOT EXISTS profiles_username_lower_prefix_idx
  ON public.profiles (lower(username) text_pattern_ops);

CREATE TABLE public.community_consents (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  terms_version text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT community_consents_terms_version_check CHECK (
    char_length(terms_version) BETWEEN 1 AND 20
  )
);

CREATE TABLE public.community_suspensions (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  suspended_until timestamptz NOT NULL,
  reason text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT community_suspensions_reason_check CHECK (
    reason IS NULL OR char_length(reason) <= 500
  )
);

CREATE TABLE public.friendships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_low uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_high uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requester_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  CONSTRAINT friendships_pair_order_check CHECK (user_low < user_high),
  CONSTRAINT friendships_requester_check CHECK (requester_id IN (user_low, user_high)),
  CONSTRAINT friendships_status_check CHECK (status IN ('pending', 'accepted')),
  CONSTRAINT friendships_pair_key UNIQUE (user_low, user_high)
);

CREATE INDEX friendships_user_low_status_idx ON public.friendships (user_low, status);
CREATE INDEX friendships_user_high_status_idx ON public.friendships (user_high, status);
CREATE INDEX friendships_requester_pending_idx
  ON public.friendships (requester_id)
  WHERE status = 'pending';

CREATE TABLE public.user_blocks (
  blocker_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT user_blocks_not_self_check CHECK (blocker_id <> blocked_id)
);

CREATE INDEX user_blocks_blocked_idx ON public.user_blocks (blocked_id, blocker_id);

ALTER TABLE public.community_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_suspensions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.community_consents FROM anon, authenticated;
REVOKE ALL ON TABLE public.community_suspensions FROM anon, authenticated;
REVOKE ALL ON TABLE public.friendships FROM anon, authenticated;
REVOKE ALL ON TABLE public.user_blocks FROM anon, authenticated;
GRANT SELECT ON TABLE public.community_consents TO authenticated;
GRANT SELECT ON TABLE public.friendships TO authenticated;
GRANT SELECT ON TABLE public.user_blocks TO authenticated;
GRANT ALL ON TABLE public.community_consents TO service_role;
GRANT ALL ON TABLE public.community_suspensions TO service_role;
GRANT ALL ON TABLE public.friendships TO service_role;
GRANT ALL ON TABLE public.user_blocks TO service_role;

CREATE POLICY "Grow community consents select own"
  ON public.community_consents
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "Grow friendships select own"
  ON public.friendships
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) IN (user_low, user_high));

-- Only the blocker sees a block. Nobody can find out who blocked them.
CREATE POLICY "Grow user blocks select own"
  ON public.user_blocks
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = blocker_id);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Used by later RLS policies (e.g. hide messages from blocked senders).
-- Uses auth.uid() and takes no user parameter, so it cannot probe other users.
CREATE FUNCTION public.community_has_blocked(target_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_blocks AS block
    WHERE block.blocker_id = (select auth.uid())
      AND block.blocked_id = target_user_id
  )
$$;

REVOKE ALL ON FUNCTION public.community_has_blocked(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.community_has_blocked(uuid) TO authenticated, service_role;

CREATE FUNCTION public.community_users_blocked(first_user_id uuid, second_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_blocks AS block
    WHERE (block.blocker_id = first_user_id AND block.blocked_id = second_user_id)
       OR (block.blocker_id = second_user_id AND block.blocked_id = first_user_id)
  )
$$;

REVOKE ALL ON FUNCTION public.community_users_blocked(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_users_blocked(uuid, uuid) TO service_role;

CREATE FUNCTION public.community_are_friends(first_user_id uuid, second_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.friendships AS friendship
    WHERE friendship.user_low = LEAST(first_user_id, second_user_id)
      AND friendship.user_high = GREATEST(first_user_id, second_user_id)
      AND friendship.status = 'accepted'
  )
$$;

REVOKE ALL ON FUNCTION public.community_are_friends(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_are_friends(uuid, uuid) TO service_role;

CREATE FUNCTION public.community_assert_can_act(input_user_id uuid)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF input_user_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Community user is required';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.community_consents WHERE user_id = input_user_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'GRTOS', MESSAGE = 'Community guidelines not accepted';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.community_suspensions
    WHERE user_id = input_user_id AND suspended_until > now()
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'GRSUS', MESSAGE = 'Community access suspended';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.community_assert_can_act(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_assert_can_act(uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- RPCs (backend only)
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.community_accept_terms(input_user_id uuid, input_version text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF input_user_id IS NULL OR char_length(coalesce(input_version, '')) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid guidelines consent';
  END IF;

  INSERT INTO public.community_consents (user_id, terms_version, accepted_at)
  VALUES (input_user_id, input_version, now())
  ON CONFLICT (user_id) DO UPDATE
  SET terms_version = EXCLUDED.terms_version,
      accepted_at = EXCLUDED.accepted_at;
END;
$$;

CREATE FUNCTION public.community_send_friend_request(input_user_id uuid, input_target_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pair_low uuid;
  pair_high uuid;
  existing public.friendships%ROWTYPE;
  inserted_id uuid;
BEGIN
  PERFORM public.community_assert_can_act(input_user_id);

  IF input_target_id IS NULL OR input_target_id = input_user_id THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid friend request target';
  END IF;
  -- A block in either direction looks exactly like an unknown user.
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = input_target_id)
     OR public.community_users_blocked(input_user_id, input_target_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'User not found';
  END IF;

  pair_low := LEAST(input_user_id, input_target_id);
  pair_high := GREATEST(input_user_id, input_target_id);

  INSERT INTO public.friendships (user_low, user_high, requester_id)
  SELECT pair_low, pair_high, input_user_id
  WHERE (
    SELECT count(*) FROM public.friendships
    WHERE requester_id = input_user_id AND status = 'pending'
  ) < 50
  ON CONFLICT ON CONSTRAINT friendships_pair_key DO NOTHING
  RETURNING id INTO inserted_id;

  IF inserted_id IS NOT NULL THEN
    RETURN jsonb_build_object('friendship_id', inserted_id, 'status', 'pending');
  END IF;

  SELECT * INTO existing
  FROM public.friendships
  WHERE user_low = pair_low AND user_high = pair_high
  FOR UPDATE;

  IF NOT FOUND THEN
    -- Nothing conflicted, so the insert was skipped by the pending cap.
    RAISE EXCEPTION USING ERRCODE = 'GRRLM', MESSAGE = 'Too many pending friend requests';
  END IF;

  IF existing.status = 'pending' AND existing.requester_id = input_target_id THEN
    -- Crossed requests: the other person already asked, so this accepts.
    UPDATE public.friendships
    SET status = 'accepted', responded_at = now()
    WHERE id = existing.id;
    RETURN jsonb_build_object('friendship_id', existing.id, 'status', 'accepted');
  END IF;

  RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'Friend request or friendship already exists';
END;
$$;

CREATE FUNCTION public.community_respond_friend_request(
  input_user_id uuid,
  input_friendship_id uuid,
  input_accept boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  existing public.friendships%ROWTYPE;
  other_user_id uuid;
BEGIN
  IF input_user_id IS NULL OR input_friendship_id IS NULL OR input_accept IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid friend request response';
  END IF;

  SELECT * INTO existing
  FROM public.friendships
  WHERE id = input_friendship_id
    AND input_user_id IN (user_low, user_high)
    AND requester_id <> input_user_id
    AND status = 'pending'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Friend request not found';
  END IF;

  other_user_id := existing.requester_id;

  IF input_accept THEN
    PERFORM public.community_assert_can_act(input_user_id);
    IF public.community_users_blocked(input_user_id, other_user_id) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Friend request not found';
    END IF;

    UPDATE public.friendships
    SET status = 'accepted', responded_at = now()
    WHERE id = existing.id;

    RETURN jsonb_build_object('friendship_id', existing.id, 'status', 'accepted', 'user_id', other_user_id);
  END IF;

  DELETE FROM public.friendships WHERE id = existing.id;
  RETURN jsonb_build_object('friendship_id', existing.id, 'status', 'declined', 'user_id', other_user_id);
END;
$$;

CREATE FUNCTION public.community_cancel_friend_request(input_user_id uuid, input_friendship_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.friendships
  WHERE id = input_friendship_id
    AND requester_id = input_user_id
    AND status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Friend request not found';
  END IF;
END;
$$;

CREATE FUNCTION public.community_remove_friend(input_user_id uuid, input_other_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.friendships
  WHERE user_low = LEAST(input_user_id, input_other_id)
    AND user_high = GREATEST(input_user_id, input_other_id)
    AND status = 'accepted';

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Friendship not found';
  END IF;
END;
$$;

-- Blocking stays possible while suspended or without consent (self-protection).
CREATE FUNCTION public.community_block_user(input_user_id uuid, input_target_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF input_user_id IS NULL OR input_target_id IS NULL OR input_target_id = input_user_id THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid block target';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = input_target_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'User not found';
  END IF;

  INSERT INTO public.user_blocks (blocker_id, blocked_id)
  VALUES (input_user_id, input_target_id)
  ON CONFLICT (blocker_id, blocked_id) DO NOTHING;

  DELETE FROM public.friendships
  WHERE user_low = LEAST(input_user_id, input_target_id)
    AND user_high = GREATEST(input_user_id, input_target_id);
END;
$$;

CREATE FUNCTION public.community_unblock_user(input_user_id uuid, input_target_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF input_user_id IS NULL OR input_target_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid unblock target';
  END IF;

  DELETE FROM public.user_blocks
  WHERE blocker_id = input_user_id AND blocked_id = input_target_id;
END;
$$;

REVOKE ALL ON FUNCTION public.community_accept_terms(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_send_friend_request(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_respond_friend_request(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_cancel_friend_request(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_remove_friend(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_block_user(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_unblock_user(uuid, uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.community_accept_terms(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_send_friend_request(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_respond_friend_request(uuid, uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_cancel_friend_request(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_remove_friend(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_block_user(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_unblock_user(uuid, uuid) TO service_role;
