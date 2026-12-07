-- Social-Profil V1 (S5/S6): photo posts, likes and comments.
-- Additive only: new columns on public.social_media_uploads (processed file keys, size,
-- attachment) and four new backend-only tables (posts, post_media, post_likes,
-- post_comments). Existing data is not changed.
-- Rollback: docs/profile-social/rollback_social_posts.sql
--
-- Backend-only (docs/architecture-security-review-notes.md): RLS on, no client policies,
-- no grants to anon/authenticated. The API reads and writes them directly over Postgres.

-- The API re-encodes every image (metadata such as GPS removed) into a display file and a
-- thumbnail; the original upload is deleted afterwards.
ALTER TABLE public.social_media_uploads
  ADD COLUMN display_key text,
  ADD COLUMN thumb_key text,
  ADD COLUMN width integer,
  ADD COLUMN height integer,
  ADD COLUMN attached_at timestamptz;

CREATE TABLE public.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  caption text NOT NULL DEFAULT '',
  comments_enabled boolean NOT NULL DEFAULT true,
  -- published: visible · pending_review: waits for an admin (media or caption flagged) ·
  -- removed: taken down by an admin (files deleted, row kept for the moderation log)
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz,
  CONSTRAINT posts_status_check CHECK (status IN ('published', 'pending_review', 'removed')),
  CONSTRAINT posts_caption_length_check CHECK (char_length(caption) <= 2200)
);

-- Profile grid and post counts, newest first.
CREATE INDEX posts_author_created_idx
  ON public.posts (author_id, created_at DESC, id DESC)
  WHERE status <> 'removed';
-- Admin queue.
CREATE INDEX posts_review_queue_idx
  ON public.posts (created_at)
  WHERE status = 'pending_review';

CREATE TABLE public.post_media (
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  position smallint NOT NULL,
  upload_id uuid NOT NULL UNIQUE REFERENCES public.social_media_uploads(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, position),
  CONSTRAINT post_media_position_check CHECK (position >= 0 AND position < 10)
);

CREATE TABLE public.post_likes (
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX post_likes_post_created_idx ON public.post_likes (post_id, created_at DESC, user_id DESC);
CREATE INDEX post_likes_user_idx ON public.post_likes (user_id);

CREATE TABLE public.post_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL,
  -- published · pending_review (word filter / AI flagged, only the author sees it) · removed (admin)
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT post_comments_body_check CHECK (char_length(body) BETWEEN 1 AND 1000),
  CONSTRAINT post_comments_status_check CHECK (status IN ('published', 'pending_review', 'removed'))
);
CREATE INDEX post_comments_post_created_idx ON public.post_comments (post_id, created_at, id) WHERE status <> 'removed';
CREATE INDEX post_comments_author_created_idx ON public.post_comments (author_id, created_at DESC);
CREATE INDEX post_comments_review_queue_idx ON public.post_comments (created_at) WHERE status = 'pending_review';

ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_comments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.posts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.post_media FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.post_likes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.post_comments FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.posts TO service_role;
GRANT ALL ON TABLE public.post_media TO service_role;
GRANT ALL ON TABLE public.post_likes TO service_role;
GRANT ALL ON TABLE public.post_comments TO service_role;
