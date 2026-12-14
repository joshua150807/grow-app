-- S22g: photo stickers on video stories.
--   * public.story_photo_stickers: which uploads a story shows as photo stickers. Each sticker is
--     its own image upload (purpose 'story'), checked like every other image, attached to exactly
--     one story and voided together with it. The layer itself (position, shape) stays in
--     stories.overlays as {"type": "photo", "upload_id": ...}.
--   * Photo stickers on photo stories are drawn into the story picture by the app and need nothing here.
-- Backend-only (docs/architecture-security-review-notes.md): RLS on, no client policies,
-- no grants to anon/authenticated. The API reads and writes it over Postgres.
-- Rollback: docs/profile-social/rollback_social_story_photo_stickers.sql

CREATE TABLE public.story_photo_stickers (
  story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  upload_id uuid NOT NULL REFERENCES public.social_media_uploads(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (story_id, upload_id),
  CONSTRAINT story_photo_stickers_upload_key UNIQUE (upload_id)
);

ALTER TABLE public.story_photo_stickers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.story_photo_stickers FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.story_photo_stickers TO service_role;
