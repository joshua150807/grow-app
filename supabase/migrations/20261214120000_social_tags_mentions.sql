-- Social-Profil V2, S20: tag people on post photos, @mentions in captions and comments.
-- Additive only:
--   * public.post_tags: who is tagged on which photo of a post, at which spot (0..1).
--     Tags appear at once (founder, 06.12.2026); the tagged person can remove themselves.
--   * public.social_mentions: @username in a caption (comment_id NULL) or a comment.
--     Only for activity and push; the text itself stays in posts.caption / post_comments.body.
--   * public.social_profile_settings.tag_permission ('everyone' | 'following' | 'off'),
--     default 'everyone': who may tag or mention me. "following" = people I follow.
-- Backend-only (docs/architecture-security-review-notes.md): RLS on, no client policies,
-- no grants to anon/authenticated. The API reads and writes them over Postgres.
-- Rollback: docs/profile-social/rollback_social_tags_mentions.sql

CREATE TABLE public.post_tags (
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Which photo of the post (post_media.position).
  position smallint NOT NULL DEFAULT 0,
  x real NOT NULL,
  y real NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id),
  CONSTRAINT post_tags_position_check CHECK (position >= 0 AND position < 10),
  CONSTRAINT post_tags_x_check CHECK (x >= 0 AND x <= 1),
  CONSTRAINT post_tags_y_check CHECK (y >= 0 AND y <= 1)
);
-- "Markiert" tab on a profile, newest first.
CREATE INDEX post_tags_user_created_idx ON public.post_tags (user_id, created_at DESC, post_id DESC);

CREATE TABLE public.social_mentions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  comment_id uuid REFERENCES public.post_comments(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX social_mentions_caption_key ON public.social_mentions (post_id, user_id) WHERE comment_id IS NULL;
CREATE UNIQUE INDEX social_mentions_comment_key ON public.social_mentions (comment_id, user_id) WHERE comment_id IS NOT NULL;
CREATE INDEX social_mentions_user_created_idx ON public.social_mentions (user_id, created_at DESC);

ALTER TABLE public.social_profile_settings
  ADD COLUMN tag_permission text NOT NULL DEFAULT 'everyone',
  ADD CONSTRAINT social_profile_settings_tag_permission_check CHECK (tag_permission IN ('everyone', 'following', 'off'));

ALTER TABLE public.post_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_mentions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.post_tags FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.social_mentions FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.post_tags TO service_role;
GRANT ALL ON TABLE public.social_mentions TO service_role;

