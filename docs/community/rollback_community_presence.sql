-- Rollback for supabase/migrations/20261218120000_community_presence.sql (B1).
-- Removes online status, the community privacy switches and the private broadcast policies.
-- Read receipts keep working from conversation_members.last_read_at (untouched).
-- Older app builds are not affected; newer builds show no status and no "typing".

BEGIN;

DO $$
BEGIN
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS community_conversation_broadcast_select ON realtime.messages';
    EXECUTE 'DROP POLICY IF EXISTS community_conversation_broadcast_insert ON realtime.messages';
  END IF;
END;
$$;

DROP FUNCTION IF EXISTS public.community_realtime_topic_allowed(text);
DROP TABLE IF EXISTS public.community_presence;
DROP TABLE IF EXISTS public.community_user_settings;

COMMIT;
