-- Social-Profil V1 (S9-S13): videos, stories (24 h, views, archive) and highlights.
-- Additive only:
--   * public.social_media_uploads accepts videos (MP4/MOV) and stores duration and poster.
--     Videos are never approved automatically: every video waits for an admin decision.
--   * public.moderation_checks accepts the provider 'manual' (videos queued for review).
--   * New backend-only tables stories, story_views, highlights, highlight_stories.
-- Rollback: docs/profile-social/rollback_social_stories_videos.sql
-- Requires 20261209120000_social_posts.sql.
--
-- Backend-only (docs/architecture-security-review-notes.md): RLS on, no client policies,
-- no grants to anon/authenticated.

ALTER TABLE public.social_media_uploads
  ADD COLUMN duration_ms integer,
  -- Poster frame of a video (re-encoded image made by the app and checked like any image).
  ADD COLUMN poster_key text,
  ADD CONSTRAINT social_media_uploads_duration_check CHECK (duration_ms IS NULL OR duration_ms > 0);

ALTER TABLE public.social_media_uploads
  DROP CONSTRAINT social_media_uploads_kind_check,
  ADD CONSTRAINT social_media_uploads_kind_check CHECK (kind IN ('image', 'video')),
  DROP CONSTRAINT social_media_uploads_content_type_check,
  ADD CONSTRAINT social_media_uploads_content_type_check CHECK (
    content_type IN ('image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime')
  ),
  ADD CONSTRAINT social_media_uploads_kind_type_check CHECK (
    (kind = 'image') = (content_type LIKE 'image/%')
  );

ALTER TABLE public.moderation_checks
  DROP CONSTRAINT moderation_checks_provider_check,
  ADD CONSTRAINT moderation_checks_provider_check
    CHECK (provider IN ('openai', 'word_filter', 'unavailable', 'admin', 'manual'));

CREATE TABLE public.stories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  upload_id uuid NOT NULL UNIQUE REFERENCES public.social_media_uploads(id) ON DELETE RESTRICT,
  -- Editor layers (text, emoji) as data; the app draws them over the media. Validated by the API.
  overlays jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- published · pending_review (flagged image/text or a video) · removed (admin)
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  CONSTRAINT stories_status_check CHECK (status IN ('published', 'pending_review', 'removed')),
  CONSTRAINT stories_overlays_check CHECK (jsonb_typeof(overlays) = 'array' AND pg_column_size(overlays) <= 16384),
  CONSTRAINT stories_expiry_check CHECK (expires_at > created_at)
);
CREATE INDEX stories_author_created_idx ON public.stories (author_id, created_at DESC, id DESC);
CREATE INDEX stories_active_idx ON public.stories (author_id, expires_at) WHERE status = 'published';
CREATE INDEX stories_review_queue_idx ON public.stories (created_at) WHERE status = 'pending_review';

CREATE TABLE public.story_views (
  story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  viewer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (story_id, viewer_id)
);
CREATE INDEX story_views_viewer_idx ON public.story_views (viewer_id, viewed_at DESC);

CREATE TABLE public.highlights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  cover_story_id uuid REFERENCES public.stories(id) ON DELETE SET NULL,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT highlights_title_check CHECK (char_length(btrim(title)) BETWEEN 1 AND 30)
);
CREATE INDEX highlights_owner_idx ON public.highlights (owner_id, position, created_at);

CREATE TABLE public.highlight_stories (
  highlight_id uuid NOT NULL REFERENCES public.highlights(id) ON DELETE CASCADE,
  story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (highlight_id, story_id)
);
CREATE INDEX highlight_stories_story_idx ON public.highlight_stories (story_id);

ALTER TABLE public.stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.story_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.highlights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.highlight_stories ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.stories FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.story_views FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.highlights FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.highlight_stories FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.stories TO service_role;
GRANT ALL ON TABLE public.story_views TO service_role;
GRANT ALL ON TABLE public.highlights TO service_role;
GRANT ALL ON TABLE public.highlight_stories TO service_role;
