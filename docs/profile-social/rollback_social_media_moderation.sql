-- Emergency rollback for supabase/migrations/20261208120000_social_media_moderation.sql.
-- Removes the upload records and the moderation log. DELETES THAT DATA.
-- The files in the R2 bucket stay; remove the prefix social/ in the bucket if needed.
-- If the posts migration (20261209120000_social_posts.sql) is applied, run
-- rollback_social_posts.sql FIRST; its tables reference the uploads.
-- Run in the Supabase SQL editor; everything runs in one transaction.
begin;

drop table if exists public.moderation_checks;
drop table if exists public.social_media_uploads;

commit;
