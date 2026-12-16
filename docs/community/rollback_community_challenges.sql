-- Rollback for 20261229120000_community_challenges.sql (Community C1).
-- Drops challenges and their participants. Run before rollback_social_saved_posts_discover.sql.
BEGIN;

DROP TABLE IF EXISTS public.community_challenge_participants;
DROP TABLE IF EXISTS public.community_challenges;

COMMIT;
