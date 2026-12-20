-- Social-Profil V2, S17b-1: interactive story stickers.
-- Sticker layers (time, mention, poll, question) live in public.stories.overlays (jsonb, no new
-- column). These tables hold what people do with them. Additive only:
--   * public.story_poll_votes: one vote per person and story (a story has at most one poll).
--     Results are visible to the story's author only.
--   * public.story_question_answers: answers to a question sticker. Checked like comments
--     (word filter + AI); held answers wait for an admin. Only the story's author sees them.
--   * public.story_mentions: people mentioned with an @ sticker. They may open the story
--     (like tagged people on posts, S20) and see it in their activity.
--   * moderation_checks.target_type gains 'story_answer'.
-- Backend-only (docs/architecture-security-review-notes.md): RLS on, no client policies,
-- no grants to anon/authenticated. The API reads and writes them over Postgres.
-- Rollback: docs/profile-social/rollback_social_story_stickers.sql

CREATE TABLE public.story_poll_votes (
  story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  voter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  option smallint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (story_id, voter_id),
  CONSTRAINT story_poll_votes_option_check CHECK (option BETWEEN 0 AND 4)
);
CREATE INDEX story_poll_votes_story_time_idx ON public.story_poll_votes (story_id, created_at DESC);

CREATE TABLE public.story_question_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'published',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT story_question_answers_body_check CHECK (char_length(body) BETWEEN 1 AND 200),
  CONSTRAINT story_question_answers_status_check CHECK (status IN ('published', 'pending_review', 'removed'))
);
CREATE INDEX story_question_answers_story_idx ON public.story_question_answers (story_id, created_at DESC);
CREATE INDEX story_question_answers_author_idx ON public.story_question_answers (story_id, author_id);
CREATE INDEX story_question_answers_queue_idx ON public.story_question_answers (created_at) WHERE status = 'pending_review';

CREATE TABLE public.story_mentions (
  story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (story_id, user_id)
);
CREATE INDEX story_mentions_user_idx ON public.story_mentions (user_id, created_at DESC);

ALTER TABLE public.moderation_checks
  DROP CONSTRAINT moderation_checks_target_type_check,
  ADD CONSTRAINT moderation_checks_target_type_check
    CHECK (target_type IN ('media_upload', 'post', 'comment', 'story', 'story_answer'));

ALTER TABLE public.story_poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.story_question_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.story_mentions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.story_poll_votes, public.story_question_answers, public.story_mentions FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.story_poll_votes, public.story_question_answers, public.story_mentions TO service_role;
