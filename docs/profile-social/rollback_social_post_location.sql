-- Emergency rollback for supabase/migrations/20261218120000_social_post_location.sql (S22e).
-- Removes the place of all posts. Deploy the older API first (the S22e API reads these columns).
-- Run in the Supabase SQL editor; everything runs in one transaction.
begin;

alter table public.posts
  drop constraint if exists posts_location_locality_check,
  drop constraint if exists posts_location_name_check,
  drop column if exists location_locality,
  drop column if exists location_name;

commit;
