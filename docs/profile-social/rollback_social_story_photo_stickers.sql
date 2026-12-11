-- Emergency rollback for supabase/migrations/20261219120000_social_story_photo_stickers.sql (S22g).
-- Strips photo sticker layers from stories (older API code does not know them) and drops the link
-- table. The sticker uploads stay attached and are removed with the account/prefix cleanup.
-- Run BEFORE rollback_social_post_location.sql. Deploy the older API first.
-- Run in the Supabase SQL editor; everything runs in one transaction.
begin;

update public.social_media_uploads as upload
   set status = 'deleted', deleted_at = now(), moderation_status = 'blocked'
  from public.story_photo_stickers as sticker
 where sticker.upload_id = upload.id;

update public.stories
   set overlays = coalesce((
     select jsonb_agg(layer order by position)
       from jsonb_array_elements(overlays) with ordinality as item(layer, position)
      where layer->>'type' <> 'photo'
   ), '[]'::jsonb)
 where exists (select 1 from jsonb_array_elements(overlays) as item(layer) where layer->>'type' = 'photo');
drop table if exists public.story_photo_stickers;

commit;
