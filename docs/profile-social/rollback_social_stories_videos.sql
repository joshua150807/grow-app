-- Emergency rollback for supabase/migrations/20261211120000_social_stories_videos.sql.
-- DELETES ALL STORIES, STORY VIEWS AND HIGHLIGHTS, and every post that contains a video.
-- Video upload records are deleted; their files stay in R2 until the
-- social/ prefix is cleaned up.
-- Run AFTER rollback_social_story_interactions.sql (if applied) and BEFORE
-- rollback_social_post_shares_reports.sql and rollback_social_posts.sql.
-- Run in the Supabase SQL editor; everything runs in one transaction.
begin;

drop table if exists public.highlight_stories;
drop table if exists public.highlights;
drop table if exists public.story_views;
drop table if exists public.stories;

-- Posts with videos cannot exist without the video kind.
delete from public.posts
where id in (
  select media.post_id from public.post_media as media
  join public.social_media_uploads as upload on upload.id = media.upload_id
  where upload.kind = 'video'
);
delete from public.social_media_uploads where kind = 'video';

update public.moderation_checks set provider = 'unavailable' where provider = 'manual';
alter table public.moderation_checks
  drop constraint if exists moderation_checks_provider_check,
  add constraint moderation_checks_provider_check
    check (provider in ('openai', 'word_filter', 'unavailable', 'admin'));

alter table public.social_media_uploads
  drop constraint if exists social_media_uploads_kind_type_check,
  drop constraint if exists social_media_uploads_content_type_check,
  add constraint social_media_uploads_content_type_check check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  drop constraint if exists social_media_uploads_kind_check,
  add constraint social_media_uploads_kind_check check (kind in ('image')),
  drop constraint if exists social_media_uploads_duration_check,
  drop column if exists poster_key,
  drop column if exists duration_ms;

commit;
