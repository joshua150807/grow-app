-- Emergency rollback for supabase/migrations/20261212120000_social_story_interactions.sql.
-- DELETES all story likes and turns story replies into plain text messages (the text stays).
-- Run AFTER rollback_social_message_requests.sql (if applied) and BEFORE
-- rollback_social_stories_videos.sql (story_likes and messages.story_id reference
-- public.stories).
-- Run in the Supabase SQL editor; everything runs in one transaction.
begin;

drop function if exists public.community_send_story_reply(uuid, uuid, text, uuid, text);

-- Keep the conversation history: replies become ordinary text messages.
update public.messages set kind = 'text', story_id = null where kind = 'story_reply';

drop index if exists public.messages_story_idx;
alter table public.messages
  drop constraint if exists messages_story_kind_check,
  drop constraint if exists messages_kind_check,
  add constraint messages_kind_check check (kind in ('text', 'video_share', 'system', 'post_share'));
alter table public.messages drop column if exists story_id;

drop table if exists public.story_likes;

commit;
