-- Monetarisierung M1/M3: Premium-Berechtigungen (anbieterneutral) und ihr Ereignisprotokoll.
-- Additiv: keine bestehenden Tabellen werden verändert.
-- Backend-only: RLS an, keine Client-Policy. Die App liest den Status nur über GET /v1/monetization/config.
-- Rückbau: docs/monetization/rollback_monetization.sql

CREATE TABLE public.user_entitlements (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entitlement text NOT NULL,
  source text NOT NULL,
  status text NOT NULL,
  period_type text NOT NULL DEFAULT 'normal',
  -- NULL = unbefristet (nur bei admin_grant erlaubt).
  expires_at timestamptz,
  will_renew boolean NOT NULL DEFAULT false,
  store text,
  product_id text,
  original_transaction_id text,
  last_event_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_entitlements_pkey PRIMARY KEY (user_id, entitlement),
  CONSTRAINT user_entitlements_entitlement_check CHECK (entitlement IN ('premium')),
  CONSTRAINT user_entitlements_source_check CHECK (source IN ('revenuecat', 'app_store', 'play_store', 'admin_grant')),
  CONSTRAINT user_entitlements_status_check CHECK (status IN ('active', 'billing_issue', 'expired', 'revoked')),
  CONSTRAINT user_entitlements_period_type_check CHECK (period_type IN ('normal', 'trial', 'intro', 'grant')),
  CONSTRAINT user_entitlements_expiry_check CHECK (expires_at IS NOT NULL OR source = 'admin_grant'),
  CONSTRAINT user_entitlements_store_check CHECK (store IS NULL OR char_length(store) <= 32),
  CONSTRAINT user_entitlements_product_check CHECK (product_id IS NULL OR char_length(product_id) <= 200),
  CONSTRAINT user_entitlements_transaction_check CHECK (
    original_transaction_id IS NULL OR char_length(original_transaction_id) <= 200
  )
);

CREATE INDEX user_entitlements_expires_idx ON public.user_entitlements (expires_at);

ALTER TABLE public.user_entitlements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_entitlements FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_entitlements TO service_role;

-- Jedes Store-Ereignis und jede Admin-Vergabe einmal: Idempotenz (event_id) und Nachvollziehbarkeit.
-- Kein voller Webhook-Payload, nur die Felder, die wir brauchen.
CREATE TABLE public.entitlement_events (
  event_id text PRIMARY KEY,
  provider text NOT NULL,
  event_type text NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Store-seitige Kennung, falls das Ereignis keinem Grow-Nutzer zugeordnet werden kann.
  app_user_id text,
  entitlement text NOT NULL DEFAULT 'premium',
  product_id text,
  environment text,
  expires_at timestamptz,
  event_at timestamptz,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  note text,
  outcome text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT entitlement_events_id_check CHECK (char_length(event_id) BETWEEN 1 AND 200),
  CONSTRAINT entitlement_events_provider_check CHECK (provider IN ('revenuecat', 'admin')),
  CONSTRAINT entitlement_events_type_check CHECK (event_type ~ '^[A-Z_]{1,64}$'),
  CONSTRAINT entitlement_events_app_user_check CHECK (app_user_id IS NULL OR char_length(app_user_id) <= 200),
  CONSTRAINT entitlement_events_environment_check CHECK (environment IS NULL OR environment IN ('PRODUCTION', 'SANDBOX')),
  CONSTRAINT entitlement_events_note_check CHECK (note IS NULL OR char_length(note) <= 500),
  CONSTRAINT entitlement_events_outcome_check CHECK (outcome IN ('applied', 'ignored', 'unknown_user'))
);

CREATE INDEX entitlement_events_user_idx ON public.entitlement_events (user_id, received_at DESC);

ALTER TABLE public.entitlement_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.entitlement_events FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.entitlement_events TO service_role;
