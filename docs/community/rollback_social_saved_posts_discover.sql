-- Rollback for 20261228120000_social_saved_posts_discover.sql (Community B10).
-- Drops saved posts and the "Entdecken" index. Run before rollback_community_people_suggestions.sql.
BEGIN;

DROP TABLE IF EXISTS public.social_saved_posts;
DROP INDEX IF EXISTS public.posts_published_created_idx;

COMMIT;
