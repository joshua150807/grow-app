-- Creator-System V1 (C1/C2): creator videos, suspension details, audit log.
-- Additive only: new columns with null defaults, one widened check, three new backend-only tables.
-- Existing rows and existing columns are not changed.
-- Rollback: docs/creator/rollback_creator_videos.sql
-- Plan: docs/creator/creator-system-plan.md
--
-- Backend-only (docs/architecture-security-review-notes.md): the new tables have RLS on, no client
-- policies and no grants to anon/authenticated. The API reads and writes them over Postgres.
--
-- Flow: a creator uploads a video through social_media_uploads (purpose 'creator', private R2
-- bucket). creator_videos holds title, status and the review. Only when an admin approves it does
-- the backend copy the file to the public feed bucket and insert a row into public.videos. Before
-- that, nothing about the video exists in public.videos, so the feed (also in old app builds,
-- which read public.videos directly) can never show an unreviewed video.

-- 1) Applications: 18+ confirmation and the accepted creator terms (old rows stay null).
ALTER TABLE public.creator_applications
  ADD COLUMN IF NOT EXISTS confirmed_adult boolean,
  ADD COLUMN IF NOT EXISTS terms_version text,
  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;

ALTER TABLE public.creator_applications
  DROP CONSTRAINT IF EXISTS creator_applications_terms_version_check,
  ADD CONSTRAINT creator_applications_terms_version_check
    CHECK (terms_version IS NULL OR char_length(terms_version) BETWEEN 1 AND 40);

-- Applications are created only through the API (POST /v1/creator/applications), which checks the
-- 18+ confirmation, the terms and the 30-day wait after a rejection. The direct insert policy from
-- Creator-System V1 would let the app skip those checks; no app build uses it.
DROP POLICY IF EXISTS "Users can create own creator applications" ON public.creator_applications;

-- 2) Creators: who suspended and why.
ALTER TABLE public.creators
  ADD COLUMN IF NOT EXISTS suspended_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS suspension_reason text;

ALTER TABLE public.creators
  DROP CONSTRAINT IF EXISTS creators_suspension_reason_check,
  ADD CONSTRAINT creators_suspension_reason_check
    CHECK (suspension_reason IS NULL OR char_length(trim(suspension_reason)) BETWEEN 1 AND 500);

-- 3) Uploads may be creator videos.
ALTER TABLE public.social_media_uploads
  DROP CONSTRAINT social_media_uploads_purpose_check,
  ADD CONSTRAINT social_media_uploads_purpose_check CHECK (purpose IN ('post', 'story', 'chat', 'creator'));

-- 4) Feed videos know their creator (Grow's own videos stay null).
ALTER TABLE public.videos
  ADD COLUMN IF NOT EXISTS creator_id uuid REFERENCES public.creators(user_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS videos_creator_id_idx
  ON public.videos (creator_id)
  WHERE creator_id IS NOT NULL;

-- 5) Creator videos and their review.
CREATE TABLE public.creator_videos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES public.creators(user_id) ON DELETE CASCADE,
  upload_id uuid NOT NULL UNIQUE REFERENCES public.social_media_uploads(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  -- pending: waits for an admin · needs_review: an admin parked it for a second look ·
  -- approved: live in the feed (unless the creator is suspended) · rejected: with reason ·
  -- withdrawn: the creator took it back (before or after approval)
  status text NOT NULL DEFAULT 'pending',
  rejection_reason text,
  review_note text,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  published_video_id uuid UNIQUE REFERENCES public.videos(id) ON DELETE SET NULL,
  -- Object keys in the public feed bucket (deleted again on withdrawal and account deletion).
  feed_video_key text,
  feed_poster_key text,
  withdrawn_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT creator_videos_status_check
    CHECK (status IN ('pending', 'needs_review', 'approved', 'rejected', 'withdrawn')),
  CONSTRAINT creator_videos_title_check CHECK (char_length(trim(title)) BETWEEN 1 AND 80),
  CONSTRAINT creator_videos_description_check
    CHECK (description IS NULL OR char_length(description) <= 500),
  CONSTRAINT creator_videos_rejection_reason_check
    CHECK (rejection_reason IS NULL OR char_length(trim(rejection_reason)) BETWEEN 1 AND 500),
  CONSTRAINT creator_videos_rejected_reason_check
    CHECK (status <> 'rejected' OR rejection_reason IS NOT NULL),
  CONSTRAINT creator_videos_review_note_check
    CHECK (review_note IS NULL OR char_length(review_note) <= 1000)
);

CREATE INDEX creator_videos_creator_created_idx
  ON public.creator_videos (creator_id, created_at DESC);
CREATE INDEX creator_videos_queue_idx
  ON public.creator_videos (status, created_at)
  WHERE status IN ('pending', 'needs_review');

CREATE OR REPLACE FUNCTION public.set_creator_videos_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_creator_videos_updated_at ON public.creator_videos;
CREATE TRIGGER set_creator_videos_updated_at
BEFORE UPDATE ON public.creator_videos
FOR EACH ROW
EXECUTE FUNCTION public.set_creator_videos_updated_at();

-- A deleted creator (account deletion cascades auth.users → creators) takes their videos out of
-- the feed before videos.creator_id is set to null. The feed files are removed by the backend.
CREATE OR REPLACE FUNCTION public.creator_deactivate_videos_on_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE public.videos SET is_active = false WHERE creator_id = OLD.user_id;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS creator_deactivate_videos_on_delete ON public.creators;
CREATE TRIGGER creator_deactivate_videos_on_delete
BEFORE DELETE ON public.creators
FOR EACH ROW
EXECUTE FUNCTION public.creator_deactivate_videos_on_delete();

-- 6) Append-only log of every admin decision in the creator system.
CREATE TABLE public.creator_admin_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  creator_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT creator_admin_actions_action_check CHECK (action IN (
    'application_approved', 'application_rejected', 'creator_suspended', 'creator_unsuspended',
    'video_approved', 'video_rejected', 'video_needs_review', 'video_removed'
  )),
  CONSTRAINT creator_admin_actions_target_type_check CHECK (target_type IN ('application', 'creator', 'video')),
  CONSTRAINT creator_admin_actions_note_check CHECK (note IS NULL OR char_length(note) <= 1000)
);

CREATE INDEX creator_admin_actions_target_idx
  ON public.creator_admin_actions (target_type, target_id, created_at DESC);
CREATE INDEX creator_admin_actions_creator_idx
  ON public.creator_admin_actions (creator_id, created_at DESC);

-- Backend-only.
ALTER TABLE public.creator_videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_admin_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.creator_videos, public.creator_admin_actions FROM anon, authenticated;
GRANT ALL ON public.creator_videos, public.creator_admin_actions TO service_role;
