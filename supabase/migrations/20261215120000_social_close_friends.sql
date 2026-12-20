-- Social-Profil V2, S17d: "Enge Freunde" (close friends) for stories.
-- Additive only:
--   * public.close_friends: the owner's list. Only the owner sees it; nobody is told they were added.
--   * public.stories.audience ('everyone' | 'close_friends'), default 'everyone' for all
--     existing stories. Close-friends stories are visible to the author and to people on the
--     author's list who may see the profile anyway.
-- Backend-only (docs/architecture-security-review-notes.md): RLS on, no client policies,
-- no grants to anon/authenticated. The API reads and writes them over Postgres.
-- Rollback: docs/profile-social/rollback_social_close_friends.sql

CREATE TABLE public.close_friends (
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  friend_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, friend_id),
  CONSTRAINT close_friends_not_self_check CHECK (owner_id <> friend_id)
);
-- "Am I on this author's list?" for every story lookup.
CREATE INDEX close_friends_friend_idx ON public.close_friends (friend_id, owner_id);

ALTER TABLE public.stories
  ADD COLUMN audience text NOT NULL DEFAULT 'everyone',
  ADD CONSTRAINT stories_audience_check CHECK (audience IN ('everyone', 'close_friends'));

ALTER TABLE public.close_friends ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.close_friends FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.close_friends TO service_role;
