-- Backend-only atomic reorder of the active members of one habit collection.
-- The caller sends every active member of the collection in the new order.
-- The collection version is intentionally left unchanged: member order is not
-- part of the edit form's optimistic-concurrency contract.

CREATE FUNCTION public.reorder_habit_collection_members(
  input_user_id uuid,
  input_collection_id uuid,
  input_ordered_habit_ids uuid[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF input_user_id IS NULL OR input_collection_id IS NULL OR input_ordered_habit_ids IS NULL
     OR cardinality(input_ordered_habit_ids) > 500
     OR cardinality(input_ordered_habit_ids) <> (
       SELECT count(DISTINCT requested_id)
       FROM unnest(input_ordered_habit_ids) AS requested(requested_id)
     ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid habit collection reorder input';
  END IF;

  PERFORM 1
  FROM public.habit_collections AS collection
  WHERE collection.id = input_collection_id
    AND collection.user_id = input_user_id
    AND collection.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'REORDER_SCOPE_CHANGED';
  END IF;

  PERFORM 1
  FROM public.habit_collection_memberships AS membership
  WHERE membership.collection_id = input_collection_id
    AND membership.user_id = input_user_id
    AND membership.active_until IS NULL
  FOR UPDATE;

  IF cardinality(input_ordered_habit_ids) <> (
       SELECT count(*)
       FROM public.habit_collection_memberships AS membership
       WHERE membership.collection_id = input_collection_id
         AND membership.user_id = input_user_id
         AND membership.active_until IS NULL
     ) OR EXISTS (
       SELECT 1 FROM unnest(input_ordered_habit_ids) AS requested(habit_id)
       WHERE NOT EXISTS (
         SELECT 1 FROM public.habit_collection_memberships AS membership
         WHERE membership.collection_id = input_collection_id
           AND membership.user_id = input_user_id
           AND membership.active_until IS NULL
           AND membership.habit_id = requested.habit_id
       )
     ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'REORDER_SCOPE_CHANGED';
  END IF;

  UPDATE public.habit_collection_memberships AS membership
  SET position = (requested.ordinal - 1)::integer
  FROM unnest(input_ordered_habit_ids) WITH ORDINALITY AS requested(habit_id, ordinal)
  WHERE membership.collection_id = input_collection_id
    AND membership.user_id = input_user_id
    AND membership.active_until IS NULL
    AND membership.habit_id = requested.habit_id;
END;
$$;

REVOKE ALL ON FUNCTION public.reorder_habit_collection_members(uuid, uuid, uuid[])
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.reorder_habit_collection_members(uuid, uuid, uuid[])
  TO service_role;
