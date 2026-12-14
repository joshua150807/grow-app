-- Lauf-Tool V1: Läufe, die aus Apple Health (iOS) oder Health Connect (Android)
-- importiert werden. Additiv: bestehende Training-Tabellen bleiben unverändert.
-- Schreiben nur über das Backend (service_role), Clients dürfen nur eigene Zeilen lesen.

CREATE TABLE public.run_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source text NOT NULL,
  external_id text NOT NULL,
  source_app_name text,
  source_app_id text,
  started_at timestamptz NOT NULL,
  ended_at timestamptz NOT NULL,
  duration_seconds integer NOT NULL,
  distance_meters numeric(10, 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT run_activities_source_check
    CHECK (source IN ('apple_health', 'health_connect')),
  CONSTRAINT run_activities_external_id_check
    CHECK (char_length(btrim(external_id)) BETWEEN 1 AND 200),
  CONSTRAINT run_activities_source_app_name_check
    CHECK (source_app_name IS NULL OR char_length(source_app_name) <= 120),
  CONSTRAINT run_activities_source_app_id_check
    CHECK (source_app_id IS NULL OR char_length(source_app_id) <= 200),
  CONSTRAINT run_activities_time_range_check
    CHECK (ended_at > started_at),
  CONSTRAINT run_activities_duration_seconds_check
    CHECK (duration_seconds > 0 AND duration_seconds <= 172800),
  CONSTRAINT run_activities_distance_meters_check
    CHECK (distance_meters IS NULL OR (distance_meters >= 0 AND distance_meters <= 1000000)),
  CONSTRAINT run_activities_user_source_external_id_key
    UNIQUE (user_id, source, external_id)
);

CREATE INDEX run_activities_user_started_at_idx
  ON public.run_activities (user_id, started_at DESC);

ALTER TABLE public.run_activities ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.run_activities FROM anon, authenticated;
GRANT SELECT ON TABLE public.run_activities TO authenticated;
GRANT ALL ON TABLE public.run_activities TO service_role;

CREATE POLICY "Grow run activities select own"
  ON public.run_activities
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);
