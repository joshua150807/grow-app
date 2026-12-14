-- Social-Profil V2, S22e: an optional place on a post ("Standort hinzufügen").
-- Additive only: two nullable text columns on public.posts. Only the place name and the town are
-- stored, never coordinates (privacy, like the story location sticker in S22b).
-- public.posts stays backend-only (RLS on, no client policies); the API reads and writes it over Postgres.
-- Rollback: docs/profile-social/rollback_social_post_location.sql

ALTER TABLE public.posts
  ADD COLUMN location_name text,
  ADD COLUMN location_locality text;

ALTER TABLE public.posts
  ADD CONSTRAINT posts_location_name_check
    CHECK (location_name IS NULL OR (char_length(btrim(location_name)) BETWEEN 1 AND 60)),
  ADD CONSTRAINT posts_location_locality_check
    CHECK (location_locality IS NULL OR (location_name IS NOT NULL AND char_length(location_locality) <= 60));
