-- Age at registration (self-declared birth date), basis for the minimum age (16) and later the
-- creator system and ad settings.
--
-- Additive only: one new backend-only table, nothing else changes.
--
-- Security boundary: like the mentor tables, the app never reads or writes this table directly.
-- RLS is on without anon/authenticated grants or policies; the backend (service_role) binds every
-- query to the authenticated user. Users declare once; corrections go through support/admin, so a
-- minimum age check (e.g. for creators) cannot be bypassed by editing the value in the app.
--
-- Account deletion: cascades from auth.users.

CREATE TABLE public.user_age_declarations (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  birth_date date NOT NULL,
  source text NOT NULL,
  declared_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT user_age_declarations_birth_date_check CHECK (birth_date >= DATE '1900-01-01'),
  CONSTRAINT user_age_declarations_source_check CHECK (source IN ('registration', 'prompt', 'admin'))
);

ALTER TABLE public.user_age_declarations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_age_declarations FROM anon, authenticated;
GRANT ALL ON TABLE public.user_age_declarations TO service_role;

NOTIFY pgrst, 'reload schema';
