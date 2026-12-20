-- Monetarisierung M7: eigene Sponsor-Seeds (Direktvermarktung, z. B. ESN).
-- Additiv: drei neue Backend-only-Tabellen. Bestehende Tabellen und Daten bleiben unverändert.
-- RLS an, keine Client-Policy. Rückbau: docs/monetization/rollback_monetization.sql
--
-- Das Werbemittel (Bild oder Video) ist ein normaler Upload aus public.social_media_uploads
-- (purpose 'post'), den ein Admin hochlädt. Die Freigabe der Kampagne durch Admin/CEO ist die
-- manuelle Prüfung des Werbemittels.

CREATE TABLE public.ad_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  advertiser_name text NOT NULL,
  title text NOT NULL,
  body text,
  media_upload_id uuid REFERENCES public.social_media_uploads(id) ON DELETE SET NULL,
  cta_label text NOT NULL,
  cta_url text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  priority smallint NOT NULL DEFAULT 0,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  -- NULL = unbegrenzt. Gezählt werden eindeutige Nutzer pro Tag (siehe ad_campaign_views).
  max_impressions integer,
  impressions integer NOT NULL DEFAULT 0,
  clicks integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ad_campaigns_advertiser_check CHECK (char_length(advertiser_name) BETWEEN 1 AND 80),
  CONSTRAINT ad_campaigns_title_check CHECK (char_length(title) BETWEEN 1 AND 120),
  CONSTRAINT ad_campaigns_body_check CHECK (body IS NULL OR char_length(body) <= 300),
  CONSTRAINT ad_campaigns_cta_label_check CHECK (char_length(cta_label) BETWEEN 1 AND 30),
  CONSTRAINT ad_campaigns_cta_url_check CHECK (cta_url ~ '^https://' AND char_length(cta_url) <= 500),
  CONSTRAINT ad_campaigns_status_check CHECK (status IN ('draft', 'active', 'paused', 'ended')),
  CONSTRAINT ad_campaigns_priority_check CHECK (priority BETWEEN 0 AND 100),
  CONSTRAINT ad_campaigns_period_check CHECK (ends_at > starts_at),
  CONSTRAINT ad_campaigns_max_impressions_check CHECK (max_impressions IS NULL OR max_impressions > 0),
  CONSTRAINT ad_campaigns_counters_check CHECK (impressions >= 0 AND clicks >= 0)
);

CREATE INDEX ad_campaigns_serving_idx ON public.ad_campaigns (status, starts_at, ends_at)
  WHERE status = 'active';

-- Statistik für Werbekunden-Reports: nur Summen pro Tag.
CREATE TABLE public.ad_campaign_stats_daily (
  campaign_id uuid NOT NULL REFERENCES public.ad_campaigns(id) ON DELETE CASCADE,
  day date NOT NULL,
  impressions integer NOT NULL DEFAULT 0,
  clicks integer NOT NULL DEFAULT 0,
  CONSTRAINT ad_campaign_stats_daily_pkey PRIMARY KEY (campaign_id, day),
  CONSTRAINT ad_campaign_stats_daily_counters_check CHECK (impressions >= 0 AND clicks >= 0)
);

-- Doppelzählungs-Schutz: eine Impression und ein Klick pro Nutzer, Kampagne und Tag.
-- Kurzlebig: Das Backend löscht Einträge älter als 35 Tage.
CREATE TABLE public.ad_campaign_views (
  campaign_id uuid NOT NULL REFERENCES public.ad_campaigns(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL,
  event text NOT NULL,
  CONSTRAINT ad_campaign_views_pkey PRIMARY KEY (campaign_id, user_id, day, event),
  CONSTRAINT ad_campaign_views_event_check CHECK (event IN ('impression', 'click'))
);

CREATE INDEX ad_campaign_views_day_idx ON public.ad_campaign_views (day);

ALTER TABLE public.ad_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_campaign_stats_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_campaign_views ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ad_campaigns FROM anon, authenticated;
REVOKE ALL ON TABLE public.ad_campaign_stats_daily FROM anon, authenticated;
REVOKE ALL ON TABLE public.ad_campaign_views FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ad_campaigns TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ad_campaign_stats_daily TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ad_campaign_views TO service_role;
