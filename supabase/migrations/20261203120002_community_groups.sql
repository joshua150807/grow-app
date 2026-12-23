-- Community V1 groups (T5): create, rename, add/remove members, leave.
-- Additive only: backend-only RPCs on top of the conversations tables from T3, plus a trigger
-- that keeps an owner when the owner's account is deleted.
--
-- Rules: max 20 active members · only friends of the inviter · no blocks between inviter and
-- invitee · owner renames/adds/removes · everyone can leave · ownership passes on when the owner leaves.
-- Membership changes are written as kind='system' messages (Realtime + chat history).
--
-- Custom SQLSTATEs: GRNFR not friends · GRBLK blocked · GRLIM member limit · GRFOR not owner
--                   GRRLM rate cap · GRTOS guidelines missing · GRSUS suspended

-- Internal: writes a system message with username snapshots and bumps the conversation.
CREATE FUNCTION public.community_add_system_message(
  target_conversation_id uuid,
  event_type text,
  actor_id uuid,
  target_ids uuid[] DEFAULT '{}',
  extra jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  event jsonb;
  new_message_id uuid;
  new_created_at timestamptz;
BEGIN
  event := jsonb_build_object(
    'type', event_type,
    'actor_id', actor_id,
    'actor_username', (SELECT username FROM public.profiles WHERE id = actor_id),
    'target_ids', to_jsonb(coalesce(target_ids, '{}')),
    'target_usernames', coalesce((
      SELECT jsonb_agg(profile.username ORDER BY profile.username)
      FROM public.profiles AS profile
      WHERE profile.id = ANY(coalesce(target_ids, '{}'))
    ), '[]'::jsonb)
  ) || coalesce(extra, '{}'::jsonb);

  INSERT INTO public.messages (conversation_id, sender_id, kind, system_event)
  VALUES (target_conversation_id, NULL, 'system', event)
  RETURNING id, created_at INTO new_message_id, new_created_at;

  UPDATE public.conversations
  SET last_message_id = new_message_id, last_message_at = new_created_at
  WHERE id = target_conversation_id;

  RETURN new_message_id;
END;
$$;

REVOKE ALL ON FUNCTION public.community_add_system_message(uuid, text, uuid, uuid[], jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_add_system_message(uuid, text, uuid, uuid[], jsonb) TO service_role;

-- Internal: validates that every invitee can be added by the inviter.
CREATE FUNCTION public.community_assert_can_invite(inviter_id uuid, invitee_ids uuid[])
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  invitee uuid;
BEGIN
  FOREACH invitee IN ARRAY coalesce(invitee_ids, '{}') LOOP
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = invitee) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'User not found';
    END IF;
    IF public.community_users_blocked(inviter_id, invitee) THEN
      RAISE EXCEPTION USING ERRCODE = 'GRBLK', MESSAGE = 'Users blocked';
    END IF;
    IF NOT public.community_are_friends(inviter_id, invitee) THEN
      RAISE EXCEPTION USING ERRCODE = 'GRNFR', MESSAGE = 'Only friends can be added';
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.community_assert_can_invite(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_assert_can_invite(uuid, uuid[]) TO service_role;

-- Internal: locks a group and returns the caller's active role (raises if not a member).
CREATE FUNCTION public.community_lock_group(input_user_id uuid, input_conversation_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  conversation_type text;
  caller_role text;
BEGIN
  SELECT conversation.type INTO conversation_type
  FROM public.conversations AS conversation
  WHERE conversation.id = input_conversation_id
  FOR UPDATE;

  SELECT member.role INTO caller_role
  FROM public.conversation_members AS member
  WHERE member.conversation_id = input_conversation_id
    AND member.user_id = input_user_id
    AND member.left_at IS NULL;

  IF conversation_type IS NULL OR caller_role IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Conversation not found';
  END IF;
  IF conversation_type <> 'group' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Not a group conversation';
  END IF;

  RETURN caller_role;
END;
$$;

REVOKE ALL ON FUNCTION public.community_lock_group(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_lock_group(uuid, uuid) TO service_role;

CREATE FUNCTION public.community_create_group(
  input_user_id uuid,
  input_title text,
  input_member_ids uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  clean_title text;
  invitees uuid[];
  new_conversation_id uuid;
BEGIN
  PERFORM public.community_assert_can_act(input_user_id);

  clean_title := btrim(coalesce(input_title, ''));
  IF char_length(clean_title) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid group title';
  END IF;

  SELECT coalesce(array_agg(DISTINCT member_id), '{}') INTO invitees
  FROM unnest(coalesce(input_member_ids, '{}')) AS member_id
  WHERE member_id IS NOT NULL AND member_id <> input_user_id;

  IF cardinality(invitees) < 1 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A group needs at least one other member';
  END IF;
  IF cardinality(invitees) > 19 THEN
    RAISE EXCEPTION USING ERRCODE = 'GRLIM', MESSAGE = 'Group member limit reached';
  END IF;
  IF (
    SELECT count(*) FROM public.conversations
    WHERE created_by = input_user_id AND type = 'group' AND created_at > now() - interval '1 day'
  ) >= 10 THEN
    RAISE EXCEPTION USING ERRCODE = 'GRRLM', MESSAGE = 'Too many groups created';
  END IF;

  PERFORM public.community_assert_can_invite(input_user_id, invitees);

  INSERT INTO public.conversations (type, title, created_by)
  VALUES ('group', clean_title, input_user_id)
  RETURNING id INTO new_conversation_id;

  INSERT INTO public.conversation_members (conversation_id, user_id, role)
  VALUES (new_conversation_id, input_user_id, 'owner');

  INSERT INTO public.conversation_members (conversation_id, user_id, role)
  SELECT new_conversation_id, member_id, 'member' FROM unnest(invitees) AS member_id;

  PERFORM public.community_add_system_message(
    new_conversation_id, 'group_created', input_user_id, invitees, jsonb_build_object('title', clean_title)
  );

  RETURN new_conversation_id;
END;
$$;

CREATE FUNCTION public.community_rename_group(
  input_user_id uuid,
  input_conversation_id uuid,
  input_title text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  clean_title text;
  old_title text;
BEGIN
  PERFORM public.community_assert_can_act(input_user_id);
  IF public.community_lock_group(input_user_id, input_conversation_id) <> 'owner' THEN
    RAISE EXCEPTION USING ERRCODE = 'GRFOR', MESSAGE = 'Only the owner can rename the group';
  END IF;

  clean_title := btrim(coalesce(input_title, ''));
  IF char_length(clean_title) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid group title';
  END IF;

  SELECT title INTO old_title FROM public.conversations WHERE id = input_conversation_id;
  IF old_title = clean_title THEN
    RETURN;
  END IF;

  UPDATE public.conversations SET title = clean_title WHERE id = input_conversation_id;
  PERFORM public.community_add_system_message(
    input_conversation_id, 'renamed', input_user_id, '{}', jsonb_build_object('title', clean_title)
  );
END;
$$;

CREATE FUNCTION public.community_add_group_members(
  input_user_id uuid,
  input_conversation_id uuid,
  input_member_ids uuid[]
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  invitees uuid[];
  active_count integer;
BEGIN
  PERFORM public.community_assert_can_act(input_user_id);
  IF public.community_lock_group(input_user_id, input_conversation_id) <> 'owner' THEN
    RAISE EXCEPTION USING ERRCODE = 'GRFOR', MESSAGE = 'Only the owner can add members';
  END IF;

  SELECT coalesce(array_agg(DISTINCT member_id), '{}') INTO invitees
  FROM unnest(coalesce(input_member_ids, '{}')) AS member_id
  WHERE member_id IS NOT NULL
    AND member_id <> input_user_id
    AND NOT EXISTS (
      SELECT 1 FROM public.conversation_members AS member
      WHERE member.conversation_id = input_conversation_id
        AND member.user_id = member_id
        AND member.left_at IS NULL
    );

  IF cardinality(invitees) = 0 THEN
    RETURN 0;
  END IF;

  SELECT count(*) INTO active_count
  FROM public.conversation_members
  WHERE conversation_id = input_conversation_id AND left_at IS NULL;

  IF active_count + cardinality(invitees) > 20 THEN
    RAISE EXCEPTION USING ERRCODE = 'GRLIM', MESSAGE = 'Group member limit reached';
  END IF;

  PERFORM public.community_assert_can_invite(input_user_id, invitees);

  INSERT INTO public.conversation_members (conversation_id, user_id, role)
  SELECT input_conversation_id, member_id, 'member' FROM unnest(invitees) AS member_id
  ON CONFLICT (conversation_id, user_id) DO UPDATE
  SET role = 'member',
      left_at = NULL,
      removed_by = NULL,
      joined_at = now(),
      last_read_message_id = NULL,
      last_read_at = NULL,
      muted_until = NULL;

  PERFORM public.community_add_system_message(input_conversation_id, 'member_added', input_user_id, invitees);
  RETURN cardinality(invitees);
END;
$$;

-- Removing and leaving stay possible while suspended (self-protection and moderation).
CREATE FUNCTION public.community_remove_group_member(
  input_user_id uuid,
  input_conversation_id uuid,
  input_member_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF public.community_lock_group(input_user_id, input_conversation_id) <> 'owner' THEN
    RAISE EXCEPTION USING ERRCODE = 'GRFOR', MESSAGE = 'Only the owner can remove members';
  END IF;
  IF input_member_id IS NULL OR input_member_id = input_user_id THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Owner cannot remove themselves';
  END IF;

  UPDATE public.conversation_members
  SET left_at = now(), removed_by = input_user_id, role = 'member'
  WHERE conversation_id = input_conversation_id
    AND user_id = input_member_id
    AND left_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'User is not an active member';
  END IF;

  PERFORM public.community_add_system_message(
    input_conversation_id, 'member_removed', input_user_id, ARRAY[input_member_id]
  );
END;
$$;

CREATE FUNCTION public.community_leave_conversation(input_user_id uuid, input_conversation_id uuid)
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
    ORDER BY member.joined_at ASC, member.user_id ASC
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
CREATE FUNCTION public.community_promote_owner_after_member_delete()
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
        ORDER BY member.joined_at ASC, member.user_id ASC
        LIMIT 1
      );
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER conversation_members_promote_owner_after_delete
AFTER DELETE ON public.conversation_members
FOR EACH ROW EXECUTE FUNCTION public.community_promote_owner_after_member_delete();

REVOKE ALL ON FUNCTION public.community_promote_owner_after_member_delete() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.community_create_group(uuid, text, uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_rename_group(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_add_group_members(uuid, uuid, uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_remove_group_member(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.community_leave_conversation(uuid, uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.community_create_group(uuid, text, uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_rename_group(uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_add_group_members(uuid, uuid, uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_remove_group_member(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.community_leave_conversation(uuid, uuid) TO service_role;
