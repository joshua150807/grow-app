-- Community: scheduled messages ("Nachricht planen").
--
-- A user can write a text message now and pick when it is sent. The row waits here until
-- send_at; the backend's dispatcher then sends it through community_send_message as the
-- sender, so membership, blocks and message requests are checked at the moment of sending,
-- exactly like a message sent by hand. Until then nobody but the sender sees it.
--
-- Backend-only table (see docs/architecture-security-review-notes.md): RLS on, no client
-- policy, only the backend (direct Postgres connection) reads and writes it.

CREATE TABLE public.community_scheduled_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_message_id uuid NOT NULL,
  body text NOT NULL,
  send_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  sent_message_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT community_scheduled_messages_body_check CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  CONSTRAINT community_scheduled_messages_status_check
    CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'cancelled')),
  CONSTRAINT community_scheduled_messages_attempts_check CHECK (attempts >= 0),
  CONSTRAINT community_scheduled_messages_last_error_check
    CHECK (last_error IS NULL OR char_length(last_error) <= 200),
  CONSTRAINT community_scheduled_messages_client_key UNIQUE (sender_id, client_message_id)
);

-- Dispatcher: due rows in send order.
CREATE INDEX community_scheduled_messages_due_idx
  ON public.community_scheduled_messages (send_at)
  WHERE status IN ('pending', 'sending');

-- Chat screen: the sender's open scheduled messages in one conversation.
CREATE INDEX community_scheduled_messages_sender_conversation_idx
  ON public.community_scheduled_messages (sender_id, conversation_id, send_at)
  WHERE status = 'pending';

ALTER TABLE public.community_scheduled_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.community_scheduled_messages FROM anon, authenticated;
GRANT ALL ON TABLE public.community_scheduled_messages TO service_role;

COMMENT ON TABLE public.community_scheduled_messages IS
  'Text messages planned by their sender; sent by the backend dispatcher at send_at via community_send_message.';
