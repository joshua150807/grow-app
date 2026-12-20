-- Rollback for 20261230120000_community_challenge_chat.sql (Community C3).
-- Run before rollback_community_challenges.sql. Chats stay; only the link helpers go.
BEGIN;

DROP FUNCTION IF EXISTS public.community_challenge_sync_chat(uuid, uuid);
DROP INDEX IF EXISTS public.community_challenges_conversation_idx;
ALTER TABLE public.community_challenge_participants
  DROP COLUMN IF EXISTS goal_announced_at,
  DROP COLUMN IF EXISTS reminder_on;
ALTER TABLE public.community_challenges
  DROP COLUMN IF EXISTS start_announced_at,
  DROP COLUMN IF EXISTS end_announced_at,
  DROP COLUMN IF EXISTS summary_on;

COMMIT;
