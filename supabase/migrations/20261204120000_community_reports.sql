-- Community V1 reports & moderation (T6).
-- Additive only. Reports are never readable by clients; the backend writes them through
-- service_role RPCs and admins/CEOs review them through the backend (role from public.profiles).
--
-- Custom SQLSTATEs: GRRLM rate cap · GRFOR not an admin

CREATE TABLE public.content_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  target_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reason text NOT NULL,
  note text,
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'open',
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  resolution_note text,
  resolution_action text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT content_reports_target_type_check CHECK (target_type IN ('user', 'message', 'conversation')),
  CONSTRAINT content_reports_reason_check CHECK (
    reason IN ('spam', 'harassment', 'hate', 'sexual', 'violence', 'self_harm', 'other')
  ),
  CONSTRAINT content_reports_status_check CHECK (status IN ('open', 'reviewed', 'actioned', 'dismissed')),
  CONSTRAINT content_reports_note_check CHECK (note IS NULL OR char_length(note) <= 1000),
  CONSTRAINT content_reports_resolution_note_check CHECK (
    resolution_note IS NULL OR char_length(resolution_note) <= 1000
  ),
  CONSTRAINT content_reports_resolution_action_check CHECK (
    resolution_action IS NULL OR resolution_action IN ('delete_message', 'suspend_user', 'lift_suspension')
  )
);

CREATE UNIQUE INDEX content_reports_one_open_per_reporter_idx
  ON public.content_reports (reporter_id, target_type, target_id)
  WHERE status = 'open';
CREATE INDEX content_reports_status_created_idx
  ON public.content_reports (status, created_at DESC, id DESC);
CREATE INDEX content_reports_target_user_idx
  ON public.content_reports (target_user_id, status);
CREATE INDEX content_reports_reporter_created_idx
  ON public.content_reports (reporter_id, created_at DESC);

ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.content_reports FROM anon, authenticated;
GRANT ALL ON TABLE public.content_reports TO service_role;

CREATE TRIGGER content_reports_set_updated_at
BEFORE UPDATE ON public.content_reports
FOR EACH ROW EXECUTE FUNCTION public.set_community_conversation_updated_at();

-- Reporting stays possible without guidelines consent and while suspended.
CREATE FUNCTION public.community_create_report(
  input_reporter_id uuid,
  input_target_type text,
  input_target_id uuid,
  input_reason text,
  input_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  reported_user_id uuid;
  report_snapshot jsonb;
  target_message public.messages%ROWTYPE;
  target_conversation public.conversations%ROWTYPE;
  clean_note text;
  existing_id uuid;
  new_id uuid;
BEGIN
  IF input_reporter_id IS NULL OR input_target_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid report';
  END IF;
  IF input_reason NOT IN ('spam', 'harassment', 'hate', 'sexual', 'violence', 'self_harm', 'other') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid report reason';
  END IF;

  clean_note := nullif(btrim(coalesce(input_note, '')), '');
  IF clean_note IS NOT NULL AND char_length(clean_note) > 1000 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Report note too long';
  END IF;

  IF input_target_type = 'user' THEN
    IF input_target_id = input_reporter_id THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Cannot report yourself';
    END IF;
    SELECT jsonb_build_object('username', profile.username, 'bio', profile.bio)
    INTO report_snapshot
    FROM public.profiles AS profile
    WHERE profile.id = input_target_id;
    IF report_snapshot IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'User not found';
    END IF;
    reported_user_id := input_target_id;

  ELSIF input_target_type = 'message' THEN
    -- Only messages the reporter can (or could) see: they must be an active member.
    SELECT message.* INTO target_message
    FROM public.messages AS message
    JOIN public.conversation_members AS member
      ON member.conversation_id = message.conversation_id
     AND member.user_id = input_reporter_id
     AND member.left_at IS NULL
    WHERE message.id = input_target_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Message not found';
    END IF;
    IF target_message.kind = 'system' OR target_message.sender_id = input_reporter_id THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'This message cannot be reported';
    END IF;
    reported_user_id := target_message.sender_id;
    report_snapshot := jsonb_build_object(
      'conversation_id', target_message.conversation_id,
      'kind', target_message.kind,
      'body', target_message.body,
      'video_id', target_message.video_id,
      'sender_username', (SELECT username FROM public.profiles WHERE id = target_message.sender_id),
      'message_created_at', target_message.created_at,
      'deleted', target_message.deleted_at IS NOT NULL
    );

  ELSIF input_target_type = 'conversation' THEN
    SELECT conversation.* INTO target_conversation
    FROM public.conversations AS conversation
    JOIN public.conversation_members AS member
      ON member.conversation_id = conversation.id
     AND member.user_id = input_reporter_id
     AND member.left_at IS NULL
    WHERE conversation.id = input_target_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Conversation not found';
    END IF;
    reported_user_id := CASE WHEN target_conversation.type = 'group' THEN target_conversation.created_by
      WHEN target_conversation.direct_user_low = input_reporter_id THEN target_conversation.direct_user_high
      ELSE target_conversation.direct_user_low END;
    report_snapshot := jsonb_build_object(
      'type', target_conversation.type,
      'title', target_conversation.title,
      'member_count', (
        SELECT count(*) FROM public.conversation_members
        WHERE conversation_id = target_conversation.id AND left_at IS NULL
      )
    );

  ELSE
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid report target type';
  END IF;

  SELECT id INTO existing_id
  FROM public.content_reports
  WHERE reporter_id = input_reporter_id
    AND target_type = input_target_type
    AND target_id = input_target_id
    AND status = 'open';
  IF existing_id IS NOT NULL THEN
    RETURN jsonb_build_object('report_id', existing_id, 'created', false);
  END IF;

  IF (
    SELECT count(*) FROM public.content_reports
    WHERE reporter_id = input_reporter_id AND created_at > now() - interval '1 day'
  ) >= 20 THEN
    RAISE EXCEPTION USING ERRCODE = 'GRRLM', MESSAGE = 'Too many reports';
  END IF;

  INSERT INTO public.content_reports (
    reporter_id, target_type, target_id, target_user_id, reason, note, snapshot
  ) VALUES (
    input_reporter_id, input_target_type, input_target_id, reported_user_id, input_reason, clean_note, report_snapshot
  )
  ON CONFLICT (reporter_id, target_type, target_id) WHERE status = 'open' DO NOTHING
  RETURNING id INTO new_id;

  IF new_id IS NULL THEN
    SELECT id INTO existing_id
    FROM public.content_reports
    WHERE reporter_id = input_reporter_id
      AND target_type = input_target_type
      AND target_id = input_target_id
      AND status = 'open';
    RETURN jsonb_build_object('report_id', existing_id, 'created', false);
  END IF;

  RETURN jsonb_build_object('report_id', new_id, 'created', true);
END;
$$;

-- Admin review. The backend checks profiles.role too; this repeats it as defense in depth.
CREATE FUNCTION public.community_review_report(
  input_admin_id uuid,
  input_report_id uuid,
  input_status text,
  input_resolution_note text,
  input_action text,
  input_suspend_days integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  report public.content_reports%ROWTYPE;
  clean_note text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = input_admin_id AND role IN ('admin', 'ceo')
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'GRFOR', MESSAGE = 'Admin or CEO access is required';
  END IF;
  IF input_status NOT IN ('reviewed', 'actioned', 'dismissed') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid report status';
  END IF;

  clean_note := nullif(btrim(coalesce(input_resolution_note, '')), '');
  IF clean_note IS NOT NULL AND char_length(clean_note) > 1000 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Resolution note too long';
  END IF;

  SELECT * INTO report FROM public.content_reports WHERE id = input_report_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Report not found';
  END IF;

  IF input_action = 'delete_message' THEN
    IF report.target_type <> 'message' THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Only message reports can delete messages';
    END IF;
    UPDATE public.messages
    SET body = NULL, video_id = NULL, deleted_at = coalesce(deleted_at, now()), deleted_by = coalesce(deleted_by, input_admin_id)
    WHERE id = report.target_id AND kind <> 'system';
  ELSIF input_action = 'suspend_user' THEN
    IF report.target_user_id IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'No user to suspend';
    END IF;
    IF input_suspend_days IS NULL OR input_suspend_days NOT BETWEEN 1 AND 3650 THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid suspension length';
    END IF;
    INSERT INTO public.community_suspensions (user_id, suspended_until, reason, created_by)
    VALUES (report.target_user_id, now() + make_interval(days => input_suspend_days), clean_note, input_admin_id)
    ON CONFLICT (user_id) DO UPDATE
    SET suspended_until = GREATEST(public.community_suspensions.suspended_until, EXCLUDED.suspended_until),
        reason = EXCLUDED.reason,
        created_by = EXCLUDED.created_by,
        created_at = now();
  ELSIF input_action = 'lift_suspension' THEN
    IF report.target_user_id IS NOT NULL THEN
      DELETE FROM public.community_suspensions WHERE user_id = report.target_user_id;
    END IF;
  ELSIF input_action IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid moderation action';
  END IF;

  UPDATE public.content_reports
  SET status = input_status,
      reviewed_by = input_admin_id,
      reviewed_at = now(),
      resolution_note = clean_note,
      resolution_action = coalesce(input_action, resolution_action)
  WHERE id = report.id;
END;
$$;

REVOKE ALL ON FUNCTION public.community_create_report(uuid, text, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_review_report(uuid, uuid, text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_create_report(uuid, text, uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_review_report(uuid, uuid, text, text, text, integer) TO service_role;
