-- Profil-Redesign (docs/profile-social/profile-redesign-plan.md):
--   * social_profile_showcase_items: "Mein Ziel" (max 1), "Meine Erfolge" (max 10) and "Meine Top 5"
--     (max 5), entered by the person themself. Shown on the profile as up to three cards.
--   * social_profile_settings.showcase_visibility: who sees the cards ('everyone' | 'followers').
--   * social_video_reposts: feed videos ("Seeds") a person reposted to their profile.
-- Additive only. Backend-only tables (docs/architecture-security-review-notes.md): RLS on, no client
-- policies, no grants to anon/authenticated. The API reads and writes them over Postgres (getPgPool).
-- Rollback: docs/profile-social/rollback_social_profile_showcase_reposts.sql

ALTER TABLE public.social_profile_settings
  ADD COLUMN showcase_visibility text NOT NULL DEFAULT 'everyone',
  ADD CONSTRAINT social_profile_settings_showcase_visibility_check
    CHECK (showcase_visibility IN ('everyone', 'followers'));

CREATE TABLE public.social_profile_showcase_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  position smallint NOT NULL,
  title text NOT NULL,
  comment text NOT NULL DEFAULT '',
  recommendation_type text,
  link_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT social_showcase_kind_check CHECK (kind IN ('goal', 'achievement', 'recommendation')),
  CONSTRAINT social_showcase_position_check CHECK (
    position >= 0
    AND position < CASE kind WHEN 'goal' THEN 1 WHEN 'achievement' THEN 10 ELSE 5 END
  ),
  CONSTRAINT social_showcase_title_check CHECK (char_length(title) BETWEEN 1 AND 80),
  CONSTRAINT social_showcase_comment_check CHECK (char_length(comment) <= 300),
  CONSTRAINT social_showcase_recommendation_type_check CHECK (
    (kind = 'recommendation' AND recommendation_type IN ('book', 'youtube', 'podcast', 'movie', 'course', 'other'))
    OR (kind <> 'recommendation' AND recommendation_type IS NULL)
  ),
  CONSTRAINT social_showcase_link_check CHECK (
    link_url IS NULL
    OR (kind = 'recommendation' AND char_length(link_url) <= 500 AND link_url LIKE 'https://%')
  ),
  CONSTRAINT social_showcase_position_unique UNIQUE (user_id, kind, position)
);

CREATE TABLE public.social_video_reposts (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, video_id)
);

-- A profile's reposts, newest first (keyset over created_at, video_id).
CREATE INDEX social_video_reposts_user_created_idx
  ON public.social_video_reposts (user_id, created_at DESC, video_id DESC);
CREATE INDEX social_video_reposts_video_idx
  ON public.social_video_reposts (video_id);

ALTER TABLE public.social_profile_showcase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_video_reposts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.social_profile_showcase_items FROM anon, authenticated;
REVOKE ALL ON TABLE public.social_video_reposts FROM anon, authenticated;
GRANT ALL ON TABLE public.social_profile_showcase_items TO service_role;
GRANT ALL ON TABLE public.social_video_reposts TO service_role;

COMMENT ON TABLE public.social_profile_showcase_items IS
  'Profile cards (goal, achievements, top 5 recommendations) a person entered. Backend only.';
COMMENT ON TABLE public.social_video_reposts IS
  'Feed videos (Seeds) a person reposted to their profile. Backend only.';
