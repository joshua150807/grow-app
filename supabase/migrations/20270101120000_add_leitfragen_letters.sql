-- "Brief an mich": Brief an das zukünftige Ich nach Abschluss aller Leitfragen.
-- Additiv: keine bestehenden Tabellen werden verändert.
-- Zugriff ausschließlich über das Backend (service_role). Clients haben keinen direkten Zugriff.
-- Das Backend gibt den Text erst ab deliver_at heraus (versiegelt bis dahin).

CREATE TABLE public.leitfragen_letters (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_letter_id text NOT NULL,
  body text NOT NULL,
  deliver_at timestamptz NOT NULL,
  opened_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT leitfragen_letters_pkey PRIMARY KEY (id),
  CONSTRAINT leitfragen_letters_client_letter_id_key UNIQUE (user_id, client_letter_id),
  CONSTRAINT leitfragen_letters_client_letter_id_check CHECK (
    client_letter_id ~ '^[A-Za-z0-9_-]{8,64}$'
  ),
  CONSTRAINT leitfragen_letters_body_check CHECK (
    char_length(btrim(body)) BETWEEN 1 AND 10000
  ),
  CONSTRAINT leitfragen_letters_deliver_after_create_check CHECK (deliver_at > created_at)
);

CREATE INDEX leitfragen_letters_user_deliver_idx
  ON public.leitfragen_letters (user_id, deliver_at);

ALTER TABLE public.leitfragen_letters ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.leitfragen_letters FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.leitfragen_letters TO service_role;
