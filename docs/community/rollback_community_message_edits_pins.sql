-- Rollback for supabase/migrations/20261220120000_community_message_edits_pins.sql (Community B2b).
-- Run before rolling back B2a, after rollback_community_admin_succession.sql. Deploy the previous backend first: the B2b backend reads these
-- columns and tables. Admins become members again; pins, edit history and notification
-- levels are lost (muted_until stays, so "Aus" stays muted).
BEGIN;

DROP FUNCTION IF EXISTS public.community_set_member_role(uuid, uuid, uuid, text);
DROP FUNCTION IF EXISTS public.community_set_pin(uuid, uuid, uuid, boolean);
DROP FUNCTION IF EXISTS public.community_forward_message(uuid, uuid, uuid, text);
DROP FUNCTION IF EXISTS public.community_edit_message(uuid, uuid, uuid, text);

DROP TRIGGER IF EXISTS content_reports_add_previous_versions ON public.content_reports;
DROP FUNCTION IF EXISTS public.community_report_add_previous_versions();

DROP TABLE IF EXISTS public.community_member_preferences;
DROP TABLE IF EXISTS public.community_pinned_messages;
DROP TABLE IF EXISTS public.community_message_edits;

UPDATE public.conversation_members SET role = 'member' WHERE role = 'admin';
ALTER TABLE public.conversation_members
  DROP CONSTRAINT conversation_members_role_check,
  ADD CONSTRAINT conversation_members_role_check CHECK (role IN ('owner', 'member'));

ALTER TABLE public.messages
  DROP COLUMN IF EXISTS forwarded,
  DROP COLUMN IF EXISTS edited_at;

COMMIT;
