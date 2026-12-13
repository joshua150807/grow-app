-- Community B10: saved posts ("Lesezeichen") and the "Entdecken" feed.
--   * social_saved_posts: posts someone saved; only they see the list, authors are not told.
--   * posts_published_created_idx: recent published posts for "Entdecken" (top of the last 14 days).
-- The backend reads and writes these directly (getPgPool); app clients have no access.
-- Rollback: docs/community/rollback_social_saved_posts_discover.sql

CREATE TABLE public.social_saved_posts (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, post_id)
);

CREATE INDEX social_saved_posts_user_saved_idx
  ON public.social_saved_posts (user_id, saved_at DESC, post_id DESC);
CREATE INDEX social_saved_posts_post_idx
  ON public.social_saved_posts (post_id);

ALTER TABLE public.social_saved_posts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.social_saved_posts FROM anon, authenticated;
GRANT ALL ON TABLE public.social_saved_posts TO service_role;

COMMENT ON TABLE public.social_saved_posts IS
  'Posts a person saved (bookmark). Private to that person. Backend only.';

CREATE INDEX posts_published_created_idx
  ON public.posts (created_at DESC, id DESC)
  WHERE status = 'published';
