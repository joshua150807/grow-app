-- Emergency rollback for supabase/migrations/20261209120000_social_posts.sql.
-- Removes posts, media links, likes and comments. DELETES ALL POSTS, LIKES AND COMMENTS. Upload records stay (S2).
-- The files in the R2 bucket stay; remove the prefix social/ in the bucket if needed.
-- If 20261210120000_social_post_shares_reports.sql is applied, run rollback_social_post_shares_reports.sql first.
-- Run in the Supabase SQL editor; everything runs in one transaction.
begin;

drop table if exists public.post_comments;
drop table if exists public.post_likes;
drop table if exists public.post_media;
drop table if exists public.posts;

alter table public.social_media_uploads
  drop column if exists attached_at,
  drop column if exists height,
  drop column if exists width,
  drop column if exists thumb_key,
  drop column if exists display_key;

commit;
