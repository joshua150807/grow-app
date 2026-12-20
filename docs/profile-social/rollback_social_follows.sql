-- Emergency rollback for supabase/migrations/20261207120000_social_follows.sql.
-- Removes follows, privacy settings and all social_* objects from that migration.
-- DELETES ALL FOLLOW DATA. Existing tables (profiles, user_blocks, …) and their data stay.
-- Run in the Supabase SQL editor; everything runs in one transaction.
begin;

drop trigger if exists social_remove_follows_on_block on public.user_blocks;
drop function if exists public.social_remove_follows_on_block();
drop function if exists public.social_set_privacy(uuid, boolean);
drop function if exists public.social_remove_follower(uuid, uuid);
drop function if exists public.social_respond_follow_request(uuid, uuid, boolean);
drop function if exists public.social_unfollow(uuid, uuid);
drop function if exists public.social_follow(uuid, uuid);
drop function if exists public.social_is_private(uuid);
drop table if exists public.follows;
drop table if exists public.social_profile_settings;

commit;
