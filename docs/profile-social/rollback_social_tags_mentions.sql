-- Emergency rollback for supabase/migrations/20261214120000_social_tags_mentions.sql.
-- Removes all photo tags, mention records and the "Wer darf mich markieren" setting.
-- Captions and comments keep their @names as plain text.
-- Run BEFORE rollback_social_message_requests.sql.
-- Run in the Supabase SQL editor; everything runs in one transaction.
begin;

drop table if exists public.social_mentions;
drop table if exists public.post_tags;
alter table public.social_profile_settings drop constraint if exists social_profile_settings_tag_permission_check;
alter table public.social_profile_settings drop column if exists tag_permission;

commit;
