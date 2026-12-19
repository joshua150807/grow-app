-- Rollback S17c music (supabase/migrations/20270110120000_social_music.sql).
-- Removes the music layers from stories, the music columns from posts and the track library.
-- The audio files stay in R2 under music/ and can be deleted there by hand.
-- Run in one transaction; deploy the API without the music code first.

BEGIN;

UPDATE public.stories
SET overlays = (
  SELECT coalesce(jsonb_agg(layer ORDER BY position), '[]'::jsonb)
  FROM jsonb_array_elements(overlays) WITH ORDINALITY AS item(layer, position)
  WHERE layer->>'type' IS DISTINCT FROM 'music'
)
WHERE overlays @> '[{"type": "music"}]'::jsonb;

DROP INDEX IF EXISTS public.posts_music_track_idx;
ALTER TABLE public.posts
  DROP CONSTRAINT IF EXISTS posts_music_clip_check,
  DROP COLUMN IF EXISTS music_track_id,
  DROP COLUMN IF EXISTS music_start_ms,
  DROP COLUMN IF EXISTS music_duration_ms;

DROP TABLE IF EXISTS public.music_tracks;

COMMIT;
