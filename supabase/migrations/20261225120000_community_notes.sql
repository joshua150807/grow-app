-- Community B7: notes above the avatar in the chats tab (docs/community/b7-plan.md).
--
-- Purely additive for old builds:
-- * community_notes: one short text (max 60 characters) per person, visible to friends for 24
--   hours. A new note replaces the old one. Admins can remove a note after a report.
-- * community_note_likes: hearts on a note. A like that is taken back stays as a row
--   (liked = false), so liking again does not push a second time.
-- * community_message_note_quotes: a reply to a note is an ordinary text message in the direct
--   chat (old builds show the reply text as it is) plus this quote of the note.
-- * content_reports may target a note.
-- All tables are backend only (RLS on, no client policy).
--
-- Rollback: docs/community/rollback_community_notes.sql

CREATE TABLE public.community_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours',
  deleted_at timestamptz,
  removed_at timestamptz,
  removed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  removal_note text,
  CONSTRAINT community_notes_body_check CHECK (
    char_length(body) BETWEEN 1 AND 60 AND body = btrim(body) AND body !~ '[\r\n]'
  ),
  CONSTRAINT community_notes_expiry_check CHECK (expires_at > created_at),
  CONSTRAINT community_notes_removal_note_check CHECK (removal_note IS NULL OR char_length(removal_note) <= 1000)
);

-- One current note per person (expired ones are closed when the next one is set).
CREATE UNIQUE INDEX community_notes_one_current_idx
  ON public.community_notes (user_id)
  WHERE deleted_at IS NULL AND removed_at IS NULL;
CREATE INDEX community_notes_user_created_idx ON public.community_notes (user_id, created_at DESC);

CREATE TABLE public.community_note_likes (
  note_id uuid NOT NULL REFERENCES public.community_notes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  liked boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (note_id, user_id)
);

CREATE TABLE public.community_message_note_quotes (
  message_id uuid PRIMARY KEY REFERENCES public.messages(id) ON DELETE CASCADE,
  note_id uuid REFERENCES public.community_notes(id) ON DELETE SET NULL,
  note_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  note_body text NOT NULL,
  CONSTRAINT community_message_note_quotes_body_check CHECK (char_length(note_body) BETWEEN 1 AND 60)
);

ALTER TABLE public.community_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_note_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_message_note_quotes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.community_notes, public.community_note_likes, public.community_message_note_quotes FROM anon, authenticated;
GRANT ALL ON TABLE public.community_notes, public.community_note_likes, public.community_message_note_quotes TO service_role;

COMMENT ON TABLE public.community_notes IS 'B7 notes (max 60 characters, 24 hours, friends only). Backend only.';
COMMENT ON TABLE public.community_note_likes IS 'B7 hearts on notes; liked = false keeps a taken-back like. Backend only.';
COMMENT ON TABLE public.community_message_note_quotes IS 'B7 quote of the note a chat message replies to. Backend only.';

ALTER TABLE public.content_reports
  DROP CONSTRAINT content_reports_target_type_check,
  ADD CONSTRAINT content_reports_target_type_check
    CHECK (target_type IN ('user', 'message', 'conversation', 'post', 'comment', 'story', 'note'));

-- The current note a viewer may see: own, or a friend's (no block either way), not expired,
-- not deleted, not removed by an admin.
CREATE FUNCTION public.community_visible_note(input_viewer_id uuid, input_note_id uuid)
RETURNS public.community_notes
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  note public.community_notes%ROWTYPE;
BEGIN
  SELECT * INTO note
  FROM public.community_notes
  WHERE id = input_note_id
    AND deleted_at IS NULL
    AND removed_at IS NULL
    AND expires_at > clock_timestamp();

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF note.user_id <> input_viewer_id AND (
    NOT public.community_are_friends(input_viewer_id, note.user_id)
    OR public.community_users_blocked(input_viewer_id, note.user_id)
  ) THEN
    RETURN NULL;
  END IF;
  RETURN note;
END;
$$;

-- Sets (or replaces) the own note. At most 10 new notes per hour.
CREATE FUNCTION public.community_set_note(input_user_id uuid, input_body text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  clean_body text;
  new_note_id uuid;
BEGIN
  PERFORM public.community_assert_can_act(input_user_id);

  clean_body := btrim(regexp_replace(coalesce(input_body, ''), '\s+', ' ', 'g'));
  IF char_length(clean_body) NOT BETWEEN 1 AND 60 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid note';
  END IF;

  IF (
    SELECT count(*) FROM public.community_notes
    WHERE user_id = input_user_id AND created_at > clock_timestamp() - interval '1 hour'
  ) >= 10 THEN
    RAISE EXCEPTION USING ERRCODE = 'GRRLM', MESSAGE = 'Too many notes';
  END IF;

  UPDATE public.community_notes
  SET deleted_at = clock_timestamp()
  WHERE user_id = input_user_id AND deleted_at IS NULL AND removed_at IS NULL;

  INSERT INTO public.community_notes (user_id, body)
  VALUES (input_user_id, clean_body)
  RETURNING id INTO new_note_id;

  RETURN new_note_id;
END;
$$;

CREATE FUNCTION public.community_delete_note(input_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  changed integer;
BEGIN
  UPDATE public.community_notes
  SET deleted_at = clock_timestamp()
  WHERE user_id = input_user_id AND deleted_at IS NULL AND removed_at IS NULL;
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed > 0;
END;
$$;

-- Heart on a friend's note. first_like is true only the very first time (push once).
CREATE FUNCTION public.community_set_note_like(input_user_id uuid, input_note_id uuid, input_liked boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  note public.community_notes%ROWTYPE;
  previous boolean;
BEGIN
  PERFORM public.community_assert_can_act(input_user_id);

  note := public.community_visible_note(input_user_id, input_note_id);
  IF note.id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Note not found';
  END IF;
  IF note.user_id = input_user_id THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Own note';
  END IF;

  SELECT liked INTO previous
  FROM public.community_note_likes
  WHERE note_id = input_note_id AND user_id = input_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    IF NOT coalesce(input_liked, false) THEN
      RETURN jsonb_build_object('note_user_id', note.user_id, 'changed', false, 'first_like', false);
    END IF;
    INSERT INTO public.community_note_likes (note_id, user_id) VALUES (input_note_id, input_user_id)
    ON CONFLICT (note_id, user_id) DO NOTHING;
    RETURN jsonb_build_object('note_user_id', note.user_id, 'changed', true, 'first_like', true);
  END IF;

  IF previous = coalesce(input_liked, false) THEN
    RETURN jsonb_build_object('note_user_id', note.user_id, 'changed', false, 'first_like', false);
  END IF;

  UPDATE public.community_note_likes
  SET liked = coalesce(input_liked, false), updated_at = clock_timestamp()
  WHERE note_id = input_note_id AND user_id = input_user_id;
  RETURN jsonb_build_object('note_user_id', note.user_id, 'changed', true, 'first_like', false);
END;
$$;

-- A reply goes into the direct chat with the friend as a text message with a quote of the note.
-- The direct chat is created if needed (friends only, no block). Idempotent over the client id.
CREATE FUNCTION public.community_reply_to_note(
  input_user_id uuid,
  input_note_id uuid,
  input_client_message_id text,
  input_body text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  note public.community_notes%ROWTYPE;
  existing public.messages%ROWTYPE;
  direct_id uuid;
  result jsonb;
BEGIN
  PERFORM public.community_assert_can_act(input_user_id);

  -- A retry of a reply that already went out returns it, even if the note expired meanwhile.
  SELECT message.* INTO existing
  FROM public.messages AS message
  JOIN public.community_message_note_quotes AS quote ON quote.message_id = message.id
  WHERE message.sender_id = input_user_id
    AND message.client_message_id = input_client_message_id
    AND quote.note_id = input_note_id;
  IF FOUND THEN
    RETURN jsonb_build_object('message_id', existing.id, 'inserted', false, 'conversation_id', existing.conversation_id);
  END IF;

  note := public.community_visible_note(input_user_id, input_note_id);
  IF note.id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Note not found';
  END IF;
  IF note.user_id = input_user_id THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Own note';
  END IF;

  direct_id := public.community_get_or_create_direct(input_user_id, note.user_id);
  result := public.community_send_message(input_user_id, direct_id, input_client_message_id, 'text', input_body, NULL);

  IF (result ->> 'inserted')::boolean THEN
    INSERT INTO public.community_message_note_quotes (message_id, note_id, note_user_id, note_body)
    VALUES ((result ->> 'message_id')::uuid, note.id, note.user_id, note.body);
  END IF;

  RETURN result || jsonb_build_object('conversation_id', direct_id);
END;
$$;

-- Admin removal after a report (the note disappears for everybody).
CREATE FUNCTION public.community_remove_note(input_admin_id uuid, input_note_id uuid, input_note text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  changed integer;
BEGIN
  UPDATE public.community_notes
  SET removed_at = clock_timestamp(), removed_by = input_admin_id, removal_note = nullif(left(btrim(coalesce(input_note, '')), 1000), '')
  WHERE id = input_note_id AND removed_at IS NULL;
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.community_visible_note(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_set_note(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_delete_note(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_set_note_like(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_reply_to_note(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_remove_note(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_visible_note(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_set_note(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_delete_note(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_set_note_like(uuid, uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_reply_to_note(uuid, uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_remove_note(uuid, uuid, text) TO service_role;
