-- Rollback for supabase/migrations/20270105120000_social_profile_showcase_reposts.sql.
-- Deletes all profile cards and reposts. Run only after the API no longer serves the routes.

DROP TABLE IF EXISTS public.social_video_reposts;
DROP TABLE IF EXISTS public.social_profile_showcase_items;

ALTER TABLE public.social_profile_settings
  DROP CONSTRAINT IF EXISTS social_profile_settings_showcase_visibility_check,
  DROP COLUMN IF EXISTS showcase_visibility;
