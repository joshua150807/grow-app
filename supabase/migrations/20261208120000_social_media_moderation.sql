-- Social-Profil V1 (S2): media uploads and the moderation log.
-- Additive only: two new backend-only tables. Existing tables and data are not changed.
-- Rollback: docs/profile-social/rollback_social_media_moderation.sql
--
-- Backend-only (docs/architecture-security-review-notes.md): RLS on, no client policies,
-- no grants to anon/authenticated. The API reads and writes them directly over Postgres.
--
-- Files live in the private R2 bucket under social/<owner_id>/<upload_id>.<ext>. The prefix per
-- owner lets account deletion remove all files even after these rows are gone (cascade).

CREATE TABLE public.social_media_uploads (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  purpose text NOT NULL,
  kind text NOT NULL,
  object_key text NOT NULL UNIQUE,
  content_type text NOT NULL,
  declared_bytes integer NOT NULL,
  byte_size integer,
  -- pending: upload URL issued · processing: checks running · ready: verified and moderated ·
  -- deleted: file removed (owner, admin or failed checks)
  status text NOT NULL DEFAULT 'pending',
  moderation_status text NOT NULL DEFAULT 'unchecked',
  created_at timestamptz NOT NULL DEFAULT now(),
  processing_started_at timestamptz,
  ready_at timestamptz,
  deleted_at timestamptz,
  CONSTRAINT social_media_uploads_purpose_check CHECK (purpose IN ('post', 'story')),
  CONSTRAINT social_media_uploads_kind_check CHECK (kind IN ('image')),
  CONSTRAINT social_media_uploads_content_type_check CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  CONSTRAINT social_media_uploads_declared_bytes_check CHECK (declared_bytes > 0),
  CONSTRAINT social_media_uploads_status_check CHECK (status IN ('pending', 'processing', 'ready', 'deleted')),
  CONSTRAINT social_media_uploads_moderation_check
    CHECK (moderation_status IN ('unchecked', 'approved', 'pending_review', 'blocked'))
);

-- Per-user caps (open uploads, uploads per day).
CREATE INDEX social_media_uploads_owner_created_idx
  ON public.social_media_uploads (owner_id, created_at DESC);
-- Admin queue "Automatisch blockiert / Zur Prüfung".
CREATE INDEX social_media_uploads_review_queue_idx
  ON public.social_media_uploads (moderation_status, ready_at)
  WHERE status = 'ready' AND moderation_status IN ('pending_review', 'blocked');

-- Append-only log of every automatic check and every admin decision.
CREATE TABLE public.moderation_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  -- Author of the checked content.
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL,
  decision text NOT NULL,
  flagged boolean NOT NULL DEFAULT false,
  categories jsonb NOT NULL DEFAULT '[]'::jsonb,
  scores jsonb,
  error text,
  attempts integer NOT NULL DEFAULT 0,
  -- Admin decisions only.
  reviewer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT moderation_checks_target_type_check CHECK (target_type IN ('media_upload', 'post', 'comment', 'story')),
  CONSTRAINT moderation_checks_provider_check CHECK (provider IN ('openai', 'word_filter', 'unavailable', 'admin')),
  CONSTRAINT moderation_checks_decision_check CHECK (decision IN ('approved', 'pending_review', 'blocked', 'removed')),
  CONSTRAINT moderation_checks_note_length_check CHECK (note IS NULL OR char_length(note) <= 1000)
);

CREATE INDEX moderation_checks_target_idx
  ON public.moderation_checks (target_type, target_id, created_at DESC);

ALTER TABLE public.social_media_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moderation_checks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.social_media_uploads FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.moderation_checks FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.social_media_uploads TO service_role;
GRANT ALL ON TABLE public.moderation_checks TO service_role;
