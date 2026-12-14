-- Rollback of 20261225120000_community_notes.sql (Community B7, notes above the avatar).
-- Run before the B6 rollback (rollback_community_chat_gifs.sql) if both are rolled back.
-- Replies to notes stay as ordinary text messages (only the quote goes); note reports are deleted.
BEGIN;

DROP FUNCTION IF EXISTS public.community_remove_note(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.community_reply_to_note(uuid, uuid, text, text);
DROP FUNCTION IF EXISTS public.community_set_note_like(uuid, uuid, boolean);
DROP FUNCTION IF EXISTS public.community_delete_note(uuid);
DROP FUNCTION IF EXISTS public.community_set_note(uuid, text);
DROP FUNCTION IF EXISTS public.community_visible_note(uuid, uuid);

DELETE FROM public.content_reports WHERE target_type = 'note';
ALTER TABLE public.content_reports
  DROP CONSTRAINT content_reports_target_type_check,
  ADD CONSTRAINT content_reports_target_type_check
    CHECK (target_type IN ('user', 'message', 'conversation', 'post', 'comment', 'story'));

DROP TABLE IF EXISTS public.community_message_note_quotes;
DROP TABLE IF EXISTS public.community_note_likes;
DROP TABLE IF EXISTS public.community_notes;

COMMIT;
