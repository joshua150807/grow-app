-- Emergency rollback for supabase/migrations/20261216120000_social_story_stickers.sql.
-- Removes poll votes, question answers and story mentions, and strips the sticker layers
-- (time, mention, poll, question) from stories so older API code only meets text and emoji.
-- Run BEFORE rollback_social_close_friends.sql.
-- Run in the Supabase SQL editor; everything runs in one transaction.
begin;

update public.stories
   set overlays = coalesce((
     select jsonb_agg(layer order by position)
       from jsonb_array_elements(overlays) with ordinality as item(layer, position)
      where layer->>'type' in ('text', 'emoji')
   ), '[]'::jsonb)
 where exists (
   select 1 from jsonb_array_elements(overlays) as item(layer)
    where layer->>'type' not in ('text', 'emoji')
 );
drop table if exists public.story_poll_votes;
drop table if exists public.story_question_answers;
drop table if exists public.story_mentions;
delete from public.moderation_checks where target_type = 'story_answer';
alter table public.moderation_checks
  drop constraint if exists moderation_checks_target_type_check,
  add constraint moderation_checks_target_type_check
    check (target_type in ('media_upload', 'post', 'comment', 'story'));

commit;
