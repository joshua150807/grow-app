-- KI Mentor P3: proactive weekly review (Grow Premium only, once a week, can be switched off).
--
-- Additive only: one new column on mentor_settings and one new backend-only table.
-- Same security boundary as the other mentor_* tables: the app never accesses them directly,
-- all access goes through the Grow backend (service_role) bound to the authenticated user.

ALTER TABLE public.mentor_settings
  ADD COLUMN weekly_review_enabled boolean NOT NULL DEFAULT true;

-- One row per user and reviewed week. The primary key is the claim: when several API
-- instances run the weekly-review ticker, only the one whose insert succeeds writes the review.
CREATE TABLE public.mentor_weekly_reviews (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  week_start date NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  conversation_id uuid REFERENCES public.mentor_conversations(id) ON DELETE SET NULL,
  error_code text,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT mentor_weekly_reviews_pkey PRIMARY KEY (user_id, week_start),
  CONSTRAINT mentor_weekly_reviews_status_check CHECK (status IN ('pending', 'done', 'skipped', 'failed')),
  CONSTRAINT mentor_weekly_reviews_error_code_check CHECK (
    error_code IS NULL OR char_length(error_code) BETWEEN 1 AND 64
  )
);

COMMENT ON TABLE public.mentor_weekly_reviews IS
  'KI Mentor weekly reviews: claim and outcome per user and week (backend only).';

ALTER TABLE public.mentor_weekly_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.mentor_weekly_reviews FROM anon, authenticated;
GRANT ALL ON TABLE public.mentor_weekly_reviews TO service_role;
