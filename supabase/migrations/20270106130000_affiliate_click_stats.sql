-- Monetarisierung M2: Klickzähler für Affiliate-Links in den Empfehlungen.
-- Ohne Personenbezug: nur Empfehlung, Anbieter, Tag und Anzahl.
-- Backend-only: RLS an, keine Client-Policy. Rückbau: docs/monetization/rollback_monetization.sql

CREATE TABLE public.affiliate_click_stats_daily (
  recommendation_id text NOT NULL,
  provider text NOT NULL,
  day date NOT NULL,
  clicks integer NOT NULL DEFAULT 0,
  CONSTRAINT affiliate_click_stats_daily_pkey PRIMARY KEY (recommendation_id, provider, day),
  CONSTRAINT affiliate_click_stats_daily_recommendation_check CHECK (recommendation_id ~ '^[a-z0-9-]{1,64}$'),
  CONSTRAINT affiliate_click_stats_daily_provider_check CHECK (provider IN ('amazon')),
  CONSTRAINT affiliate_click_stats_daily_clicks_check CHECK (clicks >= 0)
);

ALTER TABLE public.affiliate_click_stats_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.affiliate_click_stats_daily FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.affiliate_click_stats_daily TO service_role;
