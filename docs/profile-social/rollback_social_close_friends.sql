-- Emergency rollback for supabase/migrations/20261215120000_social_close_friends.sql.
-- Removes the close friends lists. Close-friends stories are DELETED first, because without
-- the audience column they would become visible to all followers.
-- Run BEFORE rollback_social_tags_mentions.sql.
-- Run in the Supabase SQL editor; everything runs in one transaction.
begin;

delete from public.highlight_stories where story_id in (select id from public.stories where audience = 'close_friends');
update public.social_media_uploads as upload
   set status = 'deleted', deleted_at = now()
  from public.stories as story
 where story.upload_id = upload.id and story.audience = 'close_friends';
delete from public.stories where audience = 'close_friends';
alter table public.stories drop constraint if exists stories_audience_check;
alter table public.stories drop column if exists audience;
drop table if exists public.close_friends;

commit;
