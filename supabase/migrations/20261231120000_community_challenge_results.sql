-- Community C4: results, Grow Points for Grow challenges, cancelling and reporting challenges.
--   * Challenge: who cancelled and why ('creator', 'admin', 'report'), and when the results were
--     booked (results_at; claimed with UPDATE ... RETURNING so it happens once).
--   * Participant: final place, whether the goal was reached and the booked Grow Points.
--   * Reports may target a challenge.
-- Grow Points are booked through public.grow_points_grant with the key challenge:<id>:<user>.
-- Additive only. Rollback: docs/community/rollback_community_challenge_results.sql

ALTER TABLE public.community_challenges
  ADD COLUMN cancelled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN cancel_reason text CHECK (cancel_reason IN ('creator', 'admin', 'report')),
  ADD COLUMN results_at timestamptz;

ALTER TABLE public.community_challenge_participants
  ADD COLUMN final_rank integer CHECK (final_rank > 0),
  ADD COLUMN completed boolean,
  ADD COLUMN reward_points integer CHECK (reward_points >= 0);

ALTER TABLE public.content_reports
  DROP CONSTRAINT content_reports_target_type_check,
  ADD CONSTRAINT content_reports_target_type_check
    CHECK (target_type IN ('user', 'message', 'conversation', 'post', 'comment', 'story', 'note', 'challenge'));
