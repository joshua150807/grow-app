-- S17c: music for stories and posts.
--   * public.music_tracks: our own music library. Every track is a file in our private R2 bucket
--     (key music/...), imported by apps/api/scripts/importMusic.ts with its licence and source as
--     proof. Tracks are never deleted while in use, only switched off (is_active = false): stories
--     and posts with a switched-off track simply play without music.
--   * Stories keep the chosen clip as a layer in stories.overlays ({"type": "music", "track_id", ...}),
--     like every other sticker. Posts get three nullable columns.
-- Backend-only (docs/architecture-security-review-notes.md): RLS on, no client policies, no grants
-- to anon/authenticated. The API reads and writes it over Postgres.
-- Rollback: docs/profile-social/rollback_social_music.sql

CREATE TABLE public.music_tracks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  artist text NOT NULL CHECK (char_length(btrim(artist)) BETWEEN 1 AND 120),
  genre text NOT NULL CHECK (genre IN ('chill', 'lofi', 'pop', 'hiphop', 'electronic', 'rock', 'acoustic', 'cinematic', 'ambient', 'classical', 'energy')),
  duration_ms integer NOT NULL CHECK (duration_ms BETWEEN 5000 AND 900000),
  audio_key text NOT NULL UNIQUE CHECK (audio_key LIKE 'music/%'),
  -- Loudness bars (0..100) for the clip picker, computed on import.
  waveform smallint[] NOT NULL CHECK (cardinality(waveform) BETWEEN 16 AND 256),
  license text NOT NULL CHECK (license IN ('cc0', 'cc_by', 'licensed')),
  source_name text NOT NULL CHECK (char_length(btrim(source_name)) BETWEEN 1 AND 120),
  source_url text CHECK (source_url IS NULL OR char_length(source_url) <= 500),
  attribution text CHECK (attribution IS NULL OR char_length(attribution) <= 300),
  is_active boolean NOT NULL DEFAULT true,
  use_count integer NOT NULL DEFAULT 0 CHECK (use_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Attribution licences need the credit line.
  CONSTRAINT music_tracks_cc_by_attribution_check CHECK (license <> 'cc_by' OR attribution IS NOT NULL)
);

CREATE INDEX music_tracks_active_popular_idx ON public.music_tracks (is_active, use_count DESC, created_at DESC);
CREATE INDEX music_tracks_genre_idx ON public.music_tracks (genre) WHERE is_active;

ALTER TABLE public.music_tracks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.music_tracks FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.music_tracks TO service_role;

ALTER TABLE public.posts
  ADD COLUMN music_track_id uuid REFERENCES public.music_tracks(id) ON DELETE SET NULL,
  ADD COLUMN music_start_ms integer,
  ADD COLUMN music_duration_ms integer;

ALTER TABLE public.posts
  ADD CONSTRAINT posts_music_clip_check CHECK (
    (music_start_ms IS NULL AND music_duration_ms IS NULL)
    OR (music_start_ms >= 0 AND music_duration_ms BETWEEN 5000 AND 15000)
  );

CREATE INDEX posts_music_track_idx ON public.posts (music_track_id) WHERE music_track_id IS NOT NULL;
