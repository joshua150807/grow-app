-- Emergency rollback for supabase/migrations/20261210120000_social_post_shares_reports.sql.
-- DELETES all shared-post chat messages and all reports on posts, comments and stories.
-- Run BEFORE rollback_social_posts.sql (messages.post_id references public.posts),
-- and AFTER rollback_social_stories_videos.sql if that migration is applied.
-- Run in the Supabase SQL editor; everything runs in one transaction.
begin;

drop function if exists public.community_send_post_share(uuid, uuid, text, uuid, text);

-- Chats whose last message is a shared post point to a message that is about to go.
update public.conversations
set last_message_id = null
where last_message_id in (select id from public.messages where kind = 'post_share');
delete from public.messages where kind = 'post_share';

drop index if exists public.messages_post_idx;
alter table public.messages
  drop constraint if exists messages_post_kind_check,
  drop constraint if exists messages_kind_check,
  add constraint messages_kind_check check (kind in ('text', 'video_share', 'system'));
alter table public.messages drop column if exists post_id;

delete from public.content_reports where target_type in ('post', 'comment', 'story');
update public.content_reports set resolution_action = null where resolution_action = 'remove_content';
alter table public.content_reports
  drop constraint if exists content_reports_target_type_check,
  add constraint content_reports_target_type_check check (target_type in ('user', 'message', 'conversation')),
  drop constraint if exists content_reports_resolution_action_check,
  add constraint content_reports_resolution_action_check check (
    resolution_action is null or resolution_action in ('delete_message', 'suspend_user', 'lift_suspension')
  );

commit;
