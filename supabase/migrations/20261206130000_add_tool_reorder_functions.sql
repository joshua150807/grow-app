-- Backend-only atomic reorder operations for the Block 1 ordering foundation.

CREATE FUNCTION public.reorder_open_todos(
  input_user_id uuid,
  input_ordered_ids uuid[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF input_user_id IS NULL OR input_ordered_ids IS NULL
     OR cardinality(input_ordered_ids) <> (
       SELECT count(DISTINCT requested_id) FROM unnest(input_ordered_ids) AS requested(requested_id)
     ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid todo reorder input';
  END IF;

  LOCK TABLE public.todos IN SHARE ROW EXCLUSIVE MODE;

  PERFORM 1 FROM public.todos
  WHERE user_id = input_user_id AND completed IS NOT TRUE
  FOR UPDATE;

  IF cardinality(input_ordered_ids) <> (
       SELECT count(*) FROM public.todos
       WHERE user_id = input_user_id AND completed IS NOT TRUE
     ) OR EXISTS (
       SELECT 1 FROM unnest(input_ordered_ids) AS requested(id)
       WHERE NOT EXISTS (
         SELECT 1 FROM public.todos AS todo
         WHERE todo.id = requested.id
           AND todo.user_id = input_user_id
           AND todo.completed IS NOT TRUE
       )
     ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'REORDER_SCOPE_CHANGED';
  END IF;

  UPDATE public.todos
  SET sort_position = NULL
  WHERE user_id = input_user_id AND completed IS NOT TRUE;

  UPDATE public.todos AS todo
  SET sort_position = (requested.ordinal - 1)::integer
  FROM unnest(input_ordered_ids) WITH ORDINALITY AS requested(id, ordinal)
  WHERE todo.id = requested.id AND todo.user_id = input_user_id;
END;
$$;

CREATE FUNCTION public.reorder_open_goals(
  input_user_id uuid,
  input_category text,
  input_ordered_ids uuid[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF input_user_id IS NULL OR input_category NOT IN ('monthly', 'yearly', 'lifetime')
     OR input_ordered_ids IS NULL
     OR cardinality(input_ordered_ids) <> (
       SELECT count(DISTINCT requested_id) FROM unnest(input_ordered_ids) AS requested(requested_id)
     ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid goal reorder input';
  END IF;

  LOCK TABLE public.goals IN SHARE ROW EXCLUSIVE MODE;

  PERFORM 1 FROM public.goals
  WHERE user_id = input_user_id AND category = input_category AND completed IS NOT TRUE
  FOR UPDATE;

  IF cardinality(input_ordered_ids) <> (
       SELECT count(*) FROM public.goals
       WHERE user_id = input_user_id AND category = input_category AND completed IS NOT TRUE
     ) OR EXISTS (
       SELECT 1 FROM unnest(input_ordered_ids) AS requested(id)
       WHERE NOT EXISTS (
         SELECT 1 FROM public.goals AS goal
         WHERE goal.id = requested.id
           AND goal.user_id = input_user_id
           AND goal.category = input_category
           AND goal.completed IS NOT TRUE
       )
     ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'REORDER_SCOPE_CHANGED';
  END IF;

  UPDATE public.goals
  SET sort_position = NULL
  WHERE user_id = input_user_id AND category = input_category AND completed IS NOT TRUE;

  UPDATE public.goals AS goal
  SET sort_position = (requested.ordinal - 1)::integer
  FROM unnest(input_ordered_ids) WITH ORDINALITY AS requested(id, ordinal)
  WHERE goal.id = requested.id
    AND goal.user_id = input_user_id
    AND goal.category = input_category;
END;
$$;

CREATE FUNCTION public.reorder_affirmations(
  input_user_id uuid,
  input_ordered_ids uuid[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF input_user_id IS NULL OR input_ordered_ids IS NULL
     OR cardinality(input_ordered_ids) <> (
       SELECT count(DISTINCT requested_id) FROM unnest(input_ordered_ids) AS requested(requested_id)
     ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid affirmation reorder input';
  END IF;

  LOCK TABLE public.affirmations IN SHARE ROW EXCLUSIVE MODE;

  PERFORM 1 FROM public.affirmations
  WHERE user_id = input_user_id
  FOR UPDATE;

  IF cardinality(input_ordered_ids) <> (
       SELECT count(*) FROM public.affirmations WHERE user_id = input_user_id
     ) OR EXISTS (
       SELECT 1 FROM unnest(input_ordered_ids) AS requested(id)
       WHERE NOT EXISTS (
         SELECT 1 FROM public.affirmations AS affirmation
         WHERE affirmation.id = requested.id AND affirmation.user_id = input_user_id
       )
     ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'REORDER_SCOPE_CHANGED';
  END IF;

  UPDATE public.affirmations SET sort_position = NULL WHERE user_id = input_user_id;

  UPDATE public.affirmations AS affirmation
  SET sort_position = (requested.ordinal - 1)::integer
  FROM unnest(input_ordered_ids) WITH ORDINALITY AS requested(id, ordinal)
  WHERE affirmation.id = requested.id AND affirmation.user_id = input_user_id;
END;
$$;

CREATE FUNCTION public.reorder_habit_top_level_open_items(
  input_user_id uuid,
  input_weekday integer,
  input_local_date date,
  input_ordered_items jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  requested_count integer;
  open_count integer;
BEGIN
  IF input_user_id IS NULL OR input_weekday NOT BETWEEN 0 AND 6
     OR input_local_date IS NULL
     OR (extract(isodow FROM input_local_date)::integer - 1) <> input_weekday
     OR input_ordered_items IS NULL OR jsonb_typeof(input_ordered_items) <> 'array' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid habit reorder input';
  END IF;

  LOCK TABLE
    public.habit_collections,
    public.habit_collection_memberships,
    public.habit_completions,
    public.habits,
    public.habit_top_level_order
  IN SHARE ROW EXCLUSIVE MODE;

  CREATE TEMP TABLE pg_temp.habit_reorder_candidates ON COMMIT DROP AS
  WITH valid_items AS (
    SELECT
      'collection'::text AS item_type,
      collection.id AS item_id,
      collection.created_at AS item_created_at,
      bool_and(completion.habit_id IS NOT NULL) AS is_completed
    FROM public.habit_collections AS collection
    JOIN public.habit_collection_memberships AS membership
      ON membership.collection_id = collection.id
     AND membership.user_id = collection.user_id
     AND membership.active_until IS NULL
    LEFT JOIN public.habit_completions AS completion
      ON completion.habit_id = membership.habit_id
     AND completion.user_id = input_user_id
     AND completion.completed_date = input_local_date
    WHERE collection.user_id = input_user_id
      AND collection.deleted_at IS NULL
      AND input_weekday = ANY(collection.days)
    GROUP BY collection.id, collection.created_at

    UNION ALL

    SELECT
      'habit'::text,
      habit.id,
      habit.created_at,
      completion.habit_id IS NOT NULL
    FROM public.habits AS habit
    LEFT JOIN public.habit_completions AS completion
      ON completion.habit_id = habit.id
     AND completion.user_id = input_user_id
     AND completion.completed_date = input_local_date
    WHERE habit.user_id = input_user_id
      AND input_weekday = ANY(habit.days)
      AND NOT EXISTS (
        SELECT 1
        FROM public.habit_collection_memberships AS membership
        JOIN public.habit_collections AS collection
          ON collection.id = membership.collection_id
         AND collection.user_id = membership.user_id
        WHERE membership.habit_id = habit.id
          AND membership.user_id = habit.user_id
          AND membership.active_until IS NULL
          AND collection.deleted_at IS NULL
          AND input_weekday = ANY(collection.days)
      )
  ), canonical AS (
    SELECT
      valid.item_type,
      valid.item_id,
      valid.is_completed,
      row_number() OVER (
        ORDER BY
          (stored.id IS NULL) DESC,
          CASE WHEN stored.id IS NULL THEN valid.item_created_at END DESC,
          stored.position ASC,
          valid.item_id ASC
      ) - 1 AS base_position
    FROM valid_items AS valid
    LEFT JOIN public.habit_top_level_order AS stored
      ON stored.user_id = input_user_id
     AND stored.weekday = input_weekday
     AND (
       (valid.item_type = 'habit' AND stored.habit_id = valid.item_id)
       OR (valid.item_type = 'collection' AND stored.collection_id = valid.item_id)
     )
  )
  SELECT
    item_type,
    item_id,
    is_completed,
    base_position::integer,
    CASE WHEN is_completed THEN NULL ELSE
      row_number() OVER (PARTITION BY is_completed ORDER BY base_position) - 1
    END AS open_position
  FROM canonical;

  SELECT count(*)::integer INTO requested_count
  FROM jsonb_array_elements(input_ordered_items);
  SELECT count(*)::integer INTO open_count
  FROM pg_temp.habit_reorder_candidates WHERE is_completed IS NOT TRUE;

  IF EXISTS (
       SELECT 1 FROM jsonb_array_elements(input_ordered_items) AS item
       WHERE jsonb_typeof(item) <> 'object'
          OR item <> jsonb_build_object('type', item->>'type', 'id', item->>'id')
          OR item->>'type' NOT IN ('habit', 'collection')
          OR NOT (item->>'id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')
     ) OR requested_count <> (
       SELECT count(DISTINCT (item->>'type', item->>'id'))
       FROM jsonb_array_elements(input_ordered_items) AS item
     ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid habit reorder items';
  END IF;

  IF requested_count <> open_count OR EXISTS (
       SELECT 1 FROM jsonb_array_elements(input_ordered_items) AS item
       WHERE NOT EXISTS (
         SELECT 1 FROM pg_temp.habit_reorder_candidates AS candidate
         WHERE candidate.is_completed IS NOT TRUE
           AND candidate.item_type = item->>'type'
           AND candidate.item_id = (item->>'id')::uuid
       )
     ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'REORDER_SCOPE_CHANGED';
  END IF;

  CREATE TEMP TABLE pg_temp.habit_reorder_result ON COMMIT DROP AS
  WITH requested AS (
    SELECT item->>'type' AS item_type, (item->>'id')::uuid AS item_id,
      (ordinality - 1)::integer AS open_position
    FROM jsonb_array_elements(input_ordered_items) WITH ORDINALITY AS value(item, ordinality)
  )
  SELECT
    slot.base_position AS position,
    CASE WHEN slot.is_completed THEN slot.item_type ELSE requested.item_type END AS item_type,
    CASE WHEN slot.is_completed THEN slot.item_id ELSE requested.item_id END AS item_id
  FROM pg_temp.habit_reorder_candidates AS slot
  LEFT JOIN requested ON requested.open_position = slot.open_position
  ORDER BY slot.base_position;

  DELETE FROM public.habit_top_level_order
  WHERE user_id = input_user_id AND weekday = input_weekday;

  INSERT INTO public.habit_top_level_order (
    user_id, weekday, habit_id, collection_id, position
  )
  SELECT
    input_user_id,
    input_weekday,
    CASE WHEN item_type = 'habit' THEN item_id END,
    CASE WHEN item_type = 'collection' THEN item_id END,
    position
  FROM pg_temp.habit_reorder_result
  ORDER BY position;
END;
$$;

REVOKE ALL ON FUNCTION public.reorder_open_todos(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reorder_open_goals(uuid, text, uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reorder_affirmations(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reorder_habit_top_level_open_items(uuid, integer, date, jsonb)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.reorder_open_todos(uuid, uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.reorder_open_goals(uuid, text, uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.reorder_affirmations(uuid, uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.reorder_habit_top_level_open_items(uuid, integer, date, jsonb)
  TO service_role;
