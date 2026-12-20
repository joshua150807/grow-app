-- Community B9: "Menschen entdecken" (suggestions) and mutual friends. Additive.
--   * community_user_settings.allow_suggestions ("Mich anderen vorschlagen", default on).
--   * community_user_settings.time_zone: the device time zone (e.g. "Europe/Berlin") sent
--     with the B1 activity heartbeat. Only used to suggest people from the same region;
--     never shown to anybody.
--   * community_suggestion_dismissals: "✕" on a suggestion hides that person for 60 days.
-- The backend reads and writes these tables directly (getPgPool); app clients have no access.
-- Rollback: docs/community/rollback_community_people_suggestions.sql
-- Requires 20261218120000_community_presence.sql.

ALTER TABLE public.community_user_settings
  ADD COLUMN allow_suggestions boolean NOT NULL DEFAULT true,
  ADD COLUMN time_zone text,
  ADD CONSTRAINT community_user_settings_time_zone_check CHECK (
    time_zone IS NULL
    OR (char_length(time_zone) BETWEEN 1 AND 64 AND time_zone ~ '^[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+){0,2}$')
  );

CREATE INDEX community_user_settings_time_zone_idx
  ON public.community_user_settings (time_zone)
  WHERE time_zone IS NOT NULL AND allow_suggestions;

CREATE TABLE public.community_suggestion_dismissals (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  dismissed_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  dismissed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, dismissed_user_id),
  CONSTRAINT community_suggestion_dismissals_not_self_check CHECK (user_id <> dismissed_user_id)
);

CREATE INDEX community_suggestion_dismissals_dismissed_idx
  ON public.community_suggestion_dismissals (dismissed_user_id);

ALTER TABLE public.community_suggestion_dismissals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.community_suggestion_dismissals FROM anon, authenticated;
GRANT ALL ON TABLE public.community_suggestion_dismissals TO service_role;

COMMENT ON TABLE public.community_suggestion_dismissals IS
  'People hidden from someone''s suggestions ("✕", 60 days). Backend only.';
