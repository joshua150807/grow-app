-- Community B1: read receipts, online status and "typing" (docs/community/b1-plan.md).
--
-- Purely additive. Two backend-only tables (see docs/architecture-security-review-notes.md):
-- RLS on, no client policy, written and read only by the backend over Postgres. The backend
-- applies every visibility rule (membership, blocks, message requests, mutual settings).
--
-- "Typing" and the live "read" hint use Supabase Realtime Broadcast on a private channel
-- conversation:<id>. Nothing is stored for that; a policy on realtime.messages only lets
-- active members of an accepted, unblocked conversation join it.
--
-- Rollback: docs/community/rollback_community_presence.sql

CREATE TABLE public.community_user_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  show_activity boolean NOT NULL DEFAULT true,
  read_receipts boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.community_user_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.community_user_settings FROM anon, authenticated;
GRANT ALL ON TABLE public.community_user_settings TO service_role;

COMMENT ON TABLE public.community_user_settings IS
  'Community privacy switches (online status, read receipts); both mutual, default on. Backend only.';

-- Only the latest activity is kept: every heartbeat overwrites it (no history).
CREATE TABLE public.community_presence (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  last_active_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.community_presence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.community_presence FROM anon, authenticated;
GRANT ALL ON TABLE public.community_presence TO service_role;

COMMENT ON TABLE public.community_presence IS
  'Last app activity per user, overwritten by the heartbeat. Shown only by the backend under the B1 rules.';

-- May the signed-in user use the private Realtime channel "conversation:<id>"?
-- Active member, no open/declined message request, no block in a direct chat.
-- Returns only a boolean for the caller's own membership, so it is safe for authenticated.
CREATE FUNCTION public.community_realtime_topic_allowed(input_topic text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller uuid := auth.uid();
  target uuid;
BEGIN
  IF caller IS NULL OR input_topic IS NULL
     OR input_topic !~ '^conversation:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN false;
  END IF;
  target := substring(input_topic FROM 14)::uuid;

  RETURN EXISTS (
    SELECT 1
    FROM public.conversation_members AS member
    JOIN public.conversations AS conversation ON conversation.id = member.conversation_id
    WHERE member.conversation_id = target
      AND member.user_id = caller
      AND member.left_at IS NULL
      AND NOT coalesce(conversation.request_status IN ('pending', 'declined'), false)
      AND (
        conversation.type = 'group'
        OR NOT EXISTS (
          SELECT 1 FROM public.user_blocks AS pair_block
          WHERE (pair_block.blocker_id = conversation.direct_user_low AND pair_block.blocked_id = conversation.direct_user_high)
             OR (pair_block.blocker_id = conversation.direct_user_high AND pair_block.blocked_id = conversation.direct_user_low)
        )
      )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.community_realtime_topic_allowed(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.community_realtime_topic_allowed(text) TO authenticated, service_role;

-- Realtime Broadcast policies. Only where Supabase Realtime exists (not in the local test DB).
DO $$
BEGIN
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    EXECUTE $policy$
      CREATE POLICY community_conversation_broadcast_select ON realtime.messages
        FOR SELECT TO authenticated
        USING (
          realtime.messages.extension = 'broadcast'
          AND public.community_realtime_topic_allowed((SELECT realtime.topic()))
        )
    $policy$;
    EXECUTE $policy$
      CREATE POLICY community_conversation_broadcast_insert ON realtime.messages
        FOR INSERT TO authenticated
        WITH CHECK (
          realtime.messages.extension = 'broadcast'
          AND public.community_realtime_topic_allowed((SELECT realtime.topic()))
        )
    $policy$;
  END IF;
END;
$$;
