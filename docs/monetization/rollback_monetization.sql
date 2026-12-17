-- Rückbau der Monetarisierung V1 (Migrationen 20270106120000, 20270106130000, 20270106140000).
--
-- Vorher:
--   1. Im Backend ADS_ENABLED, AFFILIATE_ENABLED und PREMIUM_ENABLED auf false setzen und deployen.
--      Die App blendet dann Werbung, Shop-Links und Paywall aus (Config-Endpoint).
--   2. RevenueCat-Webhook im RevenueCat-Dashboard deaktivieren.
--   3. Bei laufenden Abos: Store-Abos NICHT über diese Tabellen beenden. Kündigungen und
--      Erstattungen laufen über App Store Connect / Google Play Console.
--
-- Achtung: Löscht Abo-Status, Abo-Protokoll, Klick- und Kampagnenstatistik endgültig.
-- Vorher sichern, falls die Zahlen für Abrechnung mit Werbepartnern oder Buchhaltung gebraucht werden:
--   \copy public.ad_campaign_stats_daily to 'ad_campaign_stats_daily.csv' csv header
--   \copy public.entitlement_events to 'entitlement_events.csv' csv header

BEGIN;

DROP TABLE IF EXISTS public.ad_campaign_views;
DROP TABLE IF EXISTS public.ad_campaign_stats_daily;
DROP TABLE IF EXISTS public.ad_campaigns;
DROP TABLE IF EXISTS public.affiliate_click_stats_daily;
DROP TABLE IF EXISTS public.entitlement_events;
DROP TABLE IF EXISTS public.user_entitlements;

COMMIT;

-- Danach: Die Medien der Sponsor-Kampagnen bleiben in public.social_media_uploads (attached_at gesetzt)
-- und in R2 liegen. Bei Bedarf über das Admin-Tooling der Social-Medien entfernen.
-- Die Supabase-API-Schema-Cache-Hinweise in docs/architecture-security-review-notes.md
-- („Backend-only-Tabellen und die Supabase-API“) gelten auch für den Rückbau.
