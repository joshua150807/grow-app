-- Rollback for supabase/migrations/20261221120000_community_chat_states.sql (Community B3).
-- Deploy the previous backend first: the B3 backend reads community_chat_states.
-- Pinned and archived chats are lost; archived chats show up in the chat list again.
BEGIN;

DROP TRIGGER IF EXISTS conversation_members_clear_chat_state_after_leave ON public.conversation_members;
DROP FUNCTION IF EXISTS public.community_clear_chat_state_after_leave();
DROP FUNCTION IF EXISTS public.community_set_chat_state(uuid, uuid, boolean, boolean);
DROP TABLE IF EXISTS public.community_chat_states;

COMMIT;
