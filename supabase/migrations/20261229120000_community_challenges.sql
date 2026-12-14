-- Community C1: challenges with progress from real data (steps, deep work, training).
--   * community_challenges: official ones (created by admins, anyone may join) and private ones
--     (created by a user, invite only, at most 20 people).
--   * community_challenge_participants: invitations and memberships. Progress counts from the
--     local day of joining; it is never stored here but computed by the backend from
--     step_counts, deep_work_sessions and training_sessions_v2.
-- The backend reads and writes these tables directly (getPgPool); app clients have no access.
-- Rollback: docs/community/rollback_community_challenges.sql

CREATE TABLE public.community_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('official', 'private')),
  creator_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 60),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 300),
  metric text NOT NULL CHECK (metric IN ('steps', 'deep_work_minutes', 'training_sessions')),
  goal_type text NOT NULL CHECK (goal_type IN ('daily', 'total')),
  target integer NOT NULL CHECK (target > 0 AND target <= 2000000),
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  time_zone text NOT NULL DEFAULT 'Europe/Berlin' CHECK (char_length(time_zone) BETWEEN 1 AND 64),
  ranking_enabled boolean NOT NULL DEFAULT true,
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT community_challenges_duration_check CHECK (ends_on - starts_on BETWEEN 2 AND 29),
  CONSTRAINT community_challenges_private_creator_check CHECK (kind = 'official' OR creator_id IS NOT NULL)
);

CREATE INDEX community_challenges_official_idx
  ON public.community_challenges (ends_on DESC)
  WHERE kind = 'official' AND cancelled_at IS NULL;
CREATE INDEX community_challenges_creator_idx ON public.community_challenges (creator_id);

CREATE TABLE public.community_challenge_participants (
  challenge_id uuid NOT NULL REFERENCES public.community_challenges(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('invited', 'joined', 'declined', 'left')),
  invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  joined_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (challenge_id, user_id),
  CONSTRAINT community_challenge_participants_joined_check CHECK (status <> 'joined' OR joined_at IS NOT NULL)
);

CREATE INDEX community_challenge_participants_user_idx
  ON public.community_challenge_participants (user_id, status);

ALTER TABLE public.community_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_challenge_participants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.community_challenges, public.community_challenge_participants FROM anon, authenticated;
GRANT ALL ON TABLE public.community_challenges, public.community_challenge_participants TO service_role;

COMMENT ON TABLE public.community_challenges IS
  'Challenges (official or private, invite only). Progress is computed from real data by the backend. Backend only.';
COMMENT ON TABLE public.community_challenge_participants IS
  'Invitations and memberships of challenges. Backend only.';
