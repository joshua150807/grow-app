-- S22b: quiz and emoji-slider stickers on stories.
--   * public.story_sticker_responses: one answer per person, story and sticker kind.
--     quiz = index of the chosen answer (0-3), slider = 0-100. Answers cannot be changed.
--     The story's author sees every answer; viewers only their own (and the average after answering).
--   * Caption, hashtag, countdown, link and location stickers are layers in stories.overlays and
--     need no table (the API checks them like the other layers).
-- Backend-only (docs/architecture-security-review-notes.md): RLS on, no client policies,
-- no grants to anon/authenticated. The API reads and writes it over Postgres.
-- Rollback: docs/profile-social/rollback_social_story_sticker_responses.sql

CREATE TABLE public.story_sticker_responses (
  story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  voter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sticker text NOT NULL,
  value smallint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (story_id, voter_id, sticker),
  CONSTRAINT story_sticker_responses_sticker_check CHECK (sticker IN ('quiz', 'slider')),
  CONSTRAINT story_sticker_responses_value_check CHECK (
    (sticker = 'quiz' AND value BETWEEN 0 AND 3) OR (sticker = 'slider' AND value BETWEEN 0 AND 100)
  )
);
CREATE INDEX story_sticker_responses_story_time_idx ON public.story_sticker_responses (story_id, sticker, created_at DESC);

ALTER TABLE public.story_sticker_responses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.story_sticker_responses FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.story_sticker_responses TO service_role;
