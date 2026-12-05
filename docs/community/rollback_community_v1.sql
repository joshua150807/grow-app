-- NOTFALL-RÜCKBAU Community V1 – entfernt ALLES, was die Migrationen
-- 20261201120000 bis 20261205120000 angelegt haben (inkl. aller Community-Daten:
-- Freundschaften, Chats, Nachrichten, Meldungen, Push-Tokens).
-- Bestehende Tabellen (profiles, videos, todos, …) und ihre Daten bleiben unverändert.
-- Läuft komplett in einer Transaktion: entweder alles oder nichts.
-- KEINE Migration – nur bei Bedarf manuell im Supabase SQL Editor ausführen.

BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.messages;
  END IF;
END $$;

DROP TABLE IF EXISTS public.push_tokens CASCADE;
DROP TABLE IF EXISTS public.content_reports CASCADE;
DROP TABLE IF EXISTS public.messages CASCADE;
DROP TABLE IF EXISTS public.conversation_members CASCADE;
DROP TABLE IF EXISTS public.conversations CASCADE;
DROP TABLE IF EXISTS public.user_blocks CASCADE;
DROP TABLE IF EXISTS public.friendships CASCADE;
DROP TABLE IF EXISTS public.community_suspensions CASCADE;
DROP TABLE IF EXISTS public.community_consents CASCADE;

DO $$
DECLARE
  fn record;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure AS signature
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND (p.proname LIKE 'community\_%' OR p.proname = 'set_community_conversation_updated_at')
  LOOP
    EXECUTE 'DROP FUNCTION IF EXISTS ' || fn.signature || ' CASCADE';
  END LOOP;
END $$;

DROP INDEX IF EXISTS public.profiles_username_lower_prefix_idx;

COMMIT;
