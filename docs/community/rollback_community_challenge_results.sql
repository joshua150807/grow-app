-- Rollback for 20261231120000_community_challenge_results.sql (Community C4).
-- Run before rollback_community_challenge_chat.sql. Booked Grow Points stay in grow_points_log.
BEGIN;

DELETE FROM public.content_reports WHERE target_type = 'challenge';
ALTER TABLE public.content_reports
  DROP CONSTRAINT content_reports_target_type_check,
  ADD CONSTRAINT content_reports_target_type_check
    CHECK (target_type IN ('user', 'message', 'conversation', 'post', 'comment', 'story', 'note'));
ALTER TABLE public.community_challenge_participants
  DROP COLUMN IF EXISTS final_rank,
  DROP COLUMN IF EXISTS completed,
  DROP COLUMN IF EXISTS reward_points;
ALTER TABLE public.community_challenges
  DROP COLUMN IF EXISTS cancelled_by,
  DROP COLUMN IF EXISTS cancel_reason,
  DROP COLUMN IF EXISTS results_at;

COMMIT;
