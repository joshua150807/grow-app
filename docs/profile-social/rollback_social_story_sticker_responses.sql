-- Emergency rollback for supabase/migrations/20261217120000_social_story_sticker_responses.sql (S22b).
-- Removes quiz and slider answers and strips the S22b layers (caption, hashtag, countdown, link,
-- location, quiz, slider) from stories, so older API code only meets layers it knows.
-- Run BEFORE rollback_social_story_stickers.sql. Deploy the older API first.
-- Run in the Supabase SQL editor; everything runs in one transaction.
begin;

update public.stories
   set overlays = coalesce((
     select jsonb_agg(layer order by position)
       from jsonb_array_elements(overlays) with ordinality as item(layer, position)
      where layer->>'type' not in ('caption', 'hashtag', 'countdown', 'link', 'location', 'quiz', 'slider')
   ), '[]'::jsonb)
 where exists (
   select 1 from jsonb_array_elements(overlays) as item(layer)
    where layer->>'type' in ('caption', 'hashtag', 'countdown', 'link', 'location', 'quiz', 'slider')
 );
drop table if exists public.story_sticker_responses;

commit;
