-- Community: scheduled messages accept every client message id the app sends.
--
-- community_scheduled_messages.client_message_id was created as uuid, but the app's ids are
-- only uuids where the JS runtime offers crypto.randomUUID. On iOS/Android (Hermes) it falls
-- back to ids like "cm-<time>-<counter>-<random>", so every insert failed with 22P02 and the
-- API answered 500 INTERNAL_ERROR ("Die Nachricht konnte nicht geplant werden").
-- conversation_messages.client_message_id is text as well; the API validates 8-128 chars.

ALTER TABLE public.community_scheduled_messages
  ALTER COLUMN client_message_id TYPE text USING client_message_id::text;

ALTER TABLE public.community_scheduled_messages
  ADD CONSTRAINT community_scheduled_messages_client_message_id_check
  CHECK (char_length(client_message_id) BETWEEN 8 AND 128);
