-- Rollback for supabase/migrations/20270125120000_creator_videos.sql
-- Run in the Supabase SQL editor between begin; and commit;
--
-- Deletes all creator videos and the creator admin log. Feed rows of approved creator videos stay in
-- public.videos but are switched off first (they would otherwise lose their creator link and stay
-- live). Their files in the public feed bucket are not touched; delete them under creator/ in R2
-- if needed. Uploads with purpose 'creator' are marked deleted so the widened purpose check can
-- be restored.

update public.videos set is_active = false where creator_id is not null;

drop table if exists public.creator_admin_actions;
drop table if exists public.creator_videos;
drop function if exists public.set_creator_videos_updated_at();

drop trigger if exists creator_deactivate_videos_on_delete on public.creators;
drop function if exists public.creator_deactivate_videos_on_delete();

drop index if exists public.videos_creator_id_idx;
alter table public.videos drop column if exists creator_id;

-- Creator uploads cannot satisfy the old check; their files live under social/<owner_id>/.
delete from public.social_media_uploads where purpose = 'creator';
alter table public.social_media_uploads
  drop constraint social_media_uploads_purpose_check,
  add constraint social_media_uploads_purpose_check check (purpose in ('post', 'story', 'chat'));

-- Creators who joined without an application (POST /v1/creator/join) did not exist before.
delete from public.creators where approved_application_id is null and terms_version is not null;

alter table public.creators
  drop constraint if exists creators_suspension_reason_check,
  drop constraint if exists creators_terms_version_check,
  drop column if exists suspension_reason,
  drop column if exists suspended_by,
  drop column if exists terms_accepted_at,
  drop column if exists terms_version;
