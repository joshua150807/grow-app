-- Community B2b follow-up: owner succession prefers admins.
-- When the group owner leaves or their account is deleted, the longest-standing
-- admin becomes owner; without admins, the longest-standing member as before.
-- Signatures, system message and grants stay unchanged (old builds unaffected).
-- Rollback: docs/community/rollback_community_admin_succession.sql

CREATE OR REPLACE FUNCTION public.community_leave_conversation(input_user_id uuid, input_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller_role text;
  next_owner uuid;
BEGIN
  caller_role := public.community_lock_group(input_user_id, input_conversation_id);

  UPDATE public.conversation_members
  SET left_at = now(), role = 'member'
  WHERE conversation_id = input_conversation_id AND user_id = input_user_id;

  IF caller_role = 'owner' THEN
    SELECT member.user_id INTO next_owner
    FROM public.conversation_members AS member
    WHERE member.conversation_id = input_conversation_id AND member.left_at IS NULL
    ORDER BY (member.role = 'admin') DESC, member.joined_at ASC, member.user_id ASC
    LIMIT 1;

    IF next_owner IS NOT NULL THEN
      UPDATE public.conversation_members
      SET role = 'owner'
      WHERE conversation_id = input_conversation_id AND user_id = next_owner;
    END IF;
  END IF;

  PERFORM public.community_add_system_message(
    input_conversation_id,
    'member_left',
    input_user_id,
    '{}',
    CASE WHEN next_owner IS NOT NULL
      THEN jsonb_build_object(
        'new_owner_id', next_owner,
        'new_owner_username', (SELECT username FROM public.profiles WHERE id = next_owner)
      )
      ELSE '{}'::jsonb END
  );
END;
$$;

-- Account deletion cascades member rows; keep an owner in groups that still have members.
CREATE OR REPLACE FUNCTION public.community_promote_owner_after_member_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.role = 'owner' AND OLD.left_at IS NULL AND NOT EXISTS (
    SELECT 1 FROM public.conversation_members
    WHERE conversation_id = OLD.conversation_id AND role = 'owner' AND left_at IS NULL
  ) THEN
    UPDATE public.conversation_members
    SET role = 'owner'
    WHERE conversation_id = OLD.conversation_id
      AND user_id = (
        SELECT member.user_id
        FROM public.conversation_members AS member
        JOIN public.conversations AS conversation
          ON conversation.id = member.conversation_id AND conversation.type = 'group'
        WHERE member.conversation_id = OLD.conversation_id AND member.left_at IS NULL
        ORDER BY (member.role = 'admin') DESC, member.joined_at ASC, member.user_id ASC
        LIMIT 1
      );
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.community_promote_owner_after_member_delete() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_leave_conversation(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_leave_conversation(uuid, uuid) TO service_role;
