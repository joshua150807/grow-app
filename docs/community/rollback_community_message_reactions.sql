-- Rollback for supabase/migrations/20261219120000_community_message_reactions.sql (B2a).
-- Removes reactions, "delete for me" and reply quotes. Messages themselves stay; replies
-- become ordinary text messages. Older app builds are not affected.
-- If B2b (20261220120000_community_message_edits_pins.sql) is applied, roll that back first
-- (docs/community/rollback_community_message_edits_pins.sql): its functions use these columns.

BEGIN;

DROP FUNCTION IF EXISTS public.community_send_text_reply(uuid, uuid, text, text, uuid);
DROP FUNCTION IF EXISTS public.community_set_reaction(uuid, uuid, uuid, text);
DROP FUNCTION IF EXISTS public.community_assert_can_interact(uuid, uuid);

DROP TABLE IF EXISTS public.community_hidden_messages;
DROP TABLE IF EXISTS public.community_message_reactions;
DROP FUNCTION IF EXISTS public.community_touch_message_on_reaction();

DROP TRIGGER IF EXISTS messages_touch_on_delete ON public.messages;
DROP FUNCTION IF EXISTS public.community_touch_message_on_delete();

DROP INDEX IF EXISTS public.messages_conversation_updated_idx;
ALTER TABLE public.messages
  DROP COLUMN IF EXISTS reply_to_id,
  DROP COLUMN IF EXISTS updated_at;

COMMIT;
