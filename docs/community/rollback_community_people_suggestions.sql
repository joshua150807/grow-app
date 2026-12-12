-- Rollback for 20261227120000_community_people_suggestions.sql (Community B9).
-- Drops the dismissals and the two settings columns. Run before
-- rollback_community_message_permission.sql.
BEGIN;

DROP TABLE IF EXISTS public.community_suggestion_dismissals;
DROP INDEX IF EXISTS public.community_user_settings_time_zone_idx;
ALTER TABLE public.community_user_settings
  DROP CONSTRAINT IF EXISTS community_user_settings_time_zone_check,
  DROP COLUMN IF EXISTS time_zone,
  DROP COLUMN IF EXISTS allow_suggestions;

COMMIT;
