-- Tool-Reihenfolge: alle vier Migrationen zum Einfuegen in den Supabase SQL Editor.
-- NICHT VON HAND BEARBEITEN. Inhalt = die vier Dateien in supabase/migrations/2026120612..15
-- (ein Test prueft, dass sie identisch sind).
--
-- So benutzen: Den GESAMTEN Inhalt dieser Datei in den SQL Editor kopieren und einmal "Run".
-- Alles laeuft in EINER Transaktion: Entweder wird alles angelegt, oder bei einem Fehler nichts.
-- Ist schon etwas davon vorhanden, bricht der Block am Anfang ab und aendert nichts.
-- Erfolg: Am Ende steht "Fertig: Tool-Reihenfolge angelegt (6 von 6)" und es gab keine Fehlermeldung.
-- Der SQL Editor fragt evtl. nach, weil ALTER/UPDATE enthalten sind: bestaetigen.
-- Rueckbau: docs/tool-order/rollback_tool_order.sql

BEGIN;

DO $tool_order_check$
DECLARE
  existing integer;
BEGIN
  SELECT (SELECT count(*) FROM information_schema.columns
     WHERE table_schema = 'public' AND column_name = 'sort_position'
       AND table_name IN ('todos', 'goals', 'affirmations'))
  + (to_regclass('public.habit_top_level_order') IS NOT NULL)::int
  + (to_regprocedure('public.reorder_open_todos(uuid,uuid[])') IS NOT NULL)::int
  + (to_regprocedure('public.reorder_habit_collection_members(uuid,uuid,uuid[])') IS NOT NULL)::int INTO existing;
  IF existing <> 0 THEN
    RAISE EXCEPTION 'Tool-Reihenfolge ist schon (teilweise) angelegt (% von 6). Nichts geaendert.', existing;
  END IF;
END
$tool_order_check$;

-- ===== BEGIN 20261206120000_add_tool_reordering_foundation.sql =====
-- Additive ordering foundation for todos, goals, affirmations, and habit top-level items.
-- Reorder mutation functions intentionally remain part of the later API/repository block.

ALTER TABLE public.todos
  ADD COLUMN sort_position integer;

ALTER TABLE public.todos
  ADD CONSTRAINT todos_sort_position_check
  CHECK (sort_position IS NULL OR sort_position >= 0);

-- Todos are intentionally not backfilled: an unpositioned todo is shown by due date
-- (see the mobile todo sort), so users who never reorder keep the legacy due-date
-- order, including for todos created later. Positions are only written once the
-- user drags a todo.

CREATE INDEX todos_user_completed_sort_position_idx
  ON public.todos (user_id, completed, sort_position);

CREATE UNIQUE INDEX todos_user_open_sort_position_unique_idx
  ON public.todos (user_id, sort_position)
  WHERE completed IS NOT TRUE AND sort_position IS NOT NULL;

ALTER TABLE public.goals
  ADD COLUMN sort_position integer;

ALTER TABLE public.goals
  ADD CONSTRAINT goals_sort_position_check
  CHECK (sort_position IS NULL OR sort_position >= 0);

WITH ranked_goals AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY user_id, category
      ORDER BY created_at ASC, id ASC
    ) - 1 AS position
  FROM public.goals
  WHERE completed IS NOT TRUE
)
UPDATE public.goals AS goal
SET sort_position = ranked.position::integer
FROM ranked_goals AS ranked
WHERE goal.id = ranked.id;

UPDATE public.goals
SET sort_position = NULL
WHERE completed IS TRUE;

CREATE INDEX goals_user_category_completed_sort_position_idx
  ON public.goals (user_id, category, completed, sort_position);

CREATE UNIQUE INDEX goals_user_category_open_sort_position_unique_idx
  ON public.goals (user_id, category, sort_position)
  WHERE completed IS NOT TRUE AND sort_position IS NOT NULL;

ALTER TABLE public.affirmations
  ADD COLUMN sort_position integer;

ALTER TABLE public.affirmations
  ADD CONSTRAINT affirmations_sort_position_check
  CHECK (sort_position IS NULL OR sort_position >= 0);

WITH ranked_affirmations AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY user_id
      ORDER BY created_at DESC, id ASC
    ) - 1 AS position
  FROM public.affirmations
)
UPDATE public.affirmations AS affirmation
SET sort_position = ranked.position::integer
FROM ranked_affirmations AS ranked
WHERE affirmation.id = ranked.id;

CREATE INDEX affirmations_user_sort_position_idx
  ON public.affirmations (user_id, sort_position);

CREATE UNIQUE INDEX affirmations_user_sort_position_unique_idx
  ON public.affirmations (user_id, sort_position)
  WHERE sort_position IS NOT NULL;

-- Grow weekday convention: 0 = Monday through 6 = Sunday.
CREATE TABLE public.habit_top_level_order (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  weekday integer NOT NULL,
  habit_id uuid,
  collection_id uuid,
  position integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT habit_top_level_order_weekday_check
    CHECK (weekday BETWEEN 0 AND 6),
  CONSTRAINT habit_top_level_order_position_check
    CHECK (position >= 0),
  CONSTRAINT habit_top_level_order_exactly_one_reference_check
    CHECK ((habit_id IS NOT NULL) <> (collection_id IS NOT NULL)),
  CONSTRAINT habit_top_level_order_habit_owner_fkey
    FOREIGN KEY (habit_id, user_id)
    REFERENCES public.habits(id, user_id)
    ON DELETE CASCADE,
  CONSTRAINT habit_top_level_order_collection_owner_fkey
    FOREIGN KEY (collection_id, user_id)
    REFERENCES public.habit_collections(id, user_id)
    ON DELETE CASCADE,
  CONSTRAINT habit_top_level_order_user_weekday_position_key
    UNIQUE (user_id, weekday, position)
);

CREATE UNIQUE INDEX habit_top_level_order_habit_day_unique_idx
  ON public.habit_top_level_order (user_id, weekday, habit_id)
  WHERE habit_id IS NOT NULL;

CREATE UNIQUE INDEX habit_top_level_order_collection_day_unique_idx
  ON public.habit_top_level_order (user_id, weekday, collection_id)
  WHERE collection_id IS NOT NULL;

CREATE INDEX habit_top_level_order_user_weekday_idx
  ON public.habit_top_level_order (user_id, weekday, position);

WITH visible_top_level_items AS (
  SELECT
    collection.user_id,
    scheduled_day.weekday,
    NULL::uuid AS habit_id,
    collection.id AS collection_id,
    0 AS item_kind,
    collection.created_at AS item_created_at,
    collection.id AS item_id
  FROM public.habit_collections AS collection
  CROSS JOIN LATERAL unnest(collection.days) AS scheduled_day(weekday)
  WHERE collection.deleted_at IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.habit_collection_memberships AS membership
      WHERE membership.collection_id = collection.id
        AND membership.user_id = collection.user_id
        AND membership.active_until IS NULL
    )

  UNION ALL

  SELECT
    habit.user_id,
    scheduled_day.weekday,
    habit.id AS habit_id,
    NULL::uuid AS collection_id,
    1 AS item_kind,
    habit.created_at AS item_created_at,
    habit.id AS item_id
  FROM public.habits AS habit
  CROSS JOIN LATERAL unnest(habit.days) AS scheduled_day(weekday)
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.habit_collection_memberships AS membership
    JOIN public.habit_collections AS collection
      ON collection.id = membership.collection_id
     AND collection.user_id = membership.user_id
    WHERE membership.habit_id = habit.id
      AND membership.user_id = habit.user_id
      AND membership.active_until IS NULL
      AND collection.deleted_at IS NULL
      AND scheduled_day.weekday = ANY(collection.days)
  )
), ranked_top_level_items AS (
  SELECT
    user_id,
    weekday,
    habit_id,
    collection_id,
    row_number() OVER (
      PARTITION BY user_id, weekday
      ORDER BY item_kind ASC, item_created_at ASC, item_id ASC
    ) - 1 AS position
  FROM visible_top_level_items
)
INSERT INTO public.habit_top_level_order (
  user_id,
  weekday,
  habit_id,
  collection_id,
  position
)
SELECT
  user_id,
  weekday,
  habit_id,
  collection_id,
  position::integer
FROM ranked_top_level_items;

-- Backend-only table (AGENTS.md): the app reads and writes it only through /v1.
-- RLS stays enabled without any client policy, so a stray client grant still sees nothing.
ALTER TABLE public.habit_top_level_order ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.habit_top_level_order FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.habit_top_level_order TO service_role;
-- ===== END 20261206120000_add_tool_reordering_foundation.sql =====

-- ===== BEGIN 20261206130000_add_tool_reorder_functions.sql =====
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
-- ===== END 20261206130000_add_tool_reorder_functions.sql =====

-- ===== BEGIN 20261206140000_reset_sort_position_on_state_change.sql =====
-- Cross-version DB safeguard for the Block 1 ordering foundation (Block 3.5).
-- Old and new clients alike can update `completed` (todos/goals) or `category`
-- (goals) via a direct Supabase write that never touches sort_position. Left
-- alone, a stale non-NULL sort_position can collide with the partial unique
-- indexes on reactivation. These triggers reset sort_position to NULL inside
-- the same atomic UPDATE whenever the business open/completed state changes,
-- or the goal category changes, regardless of which client/version wrote it.
--
-- Production semantics: completed IS NOT TRUE = open. A NULL/false toggle on
-- `completed` is not itself a business state change, so it must not reset
-- sort_position; comparing (OLD.completed IS NOT TRUE) to
-- (NEW.completed IS NOT TRUE) captures exactly the open/completed transition
-- while treating NULL and false identically on both sides.

CREATE FUNCTION public.reset_todo_sort_position_on_completion_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF (OLD.completed IS NOT TRUE) <> (NEW.completed IS NOT TRUE) THEN
    NEW.sort_position := NULL;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER todos_reset_sort_position_on_completion_change
BEFORE UPDATE OF completed ON public.todos
FOR EACH ROW EXECUTE FUNCTION public.reset_todo_sort_position_on_completion_change();

REVOKE ALL ON FUNCTION public.reset_todo_sort_position_on_completion_change()
  FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.reset_goal_sort_position_on_completion_or_category_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF (OLD.completed IS NOT TRUE) <> (NEW.completed IS NOT TRUE)
     OR OLD.category IS DISTINCT FROM NEW.category THEN
    NEW.sort_position := NULL;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER goals_reset_sort_position_on_completion_or_category_change
BEFORE UPDATE OF completed, category ON public.goals
FOR EACH ROW EXECUTE FUNCTION public.reset_goal_sort_position_on_completion_or_category_change();

REVOKE ALL ON FUNCTION public.reset_goal_sort_position_on_completion_or_category_change()
  FROM PUBLIC, anon, authenticated;
-- ===== END 20261206140000_reset_sort_position_on_state_change.sql =====

-- ===== BEGIN 20261206150000_add_habit_collection_reorder.sql =====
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
-- ===== END 20261206150000_add_habit_collection_reorder.sql =====

DO $tool_order_verify$
DECLARE
  created integer;
BEGIN
  SELECT (SELECT count(*) FROM information_schema.columns
     WHERE table_schema = 'public' AND column_name = 'sort_position'
       AND table_name IN ('todos', 'goals', 'affirmations'))
  + (to_regclass('public.habit_top_level_order') IS NOT NULL)::int
  + (to_regprocedure('public.reorder_open_todos(uuid,uuid[])') IS NOT NULL)::int
  + (to_regprocedure('public.reorder_habit_collection_members(uuid,uuid,uuid[])') IS NOT NULL)::int INTO created;
  IF created <> 6 THEN
    RAISE EXCEPTION 'Unerwartetes Ergebnis (% von 6). Alles wird zurueckgerollt.', created;
  END IF;
END
$tool_order_verify$;

COMMIT;

SELECT CASE WHEN ((SELECT count(*) FROM information_schema.columns
     WHERE table_schema = 'public' AND column_name = 'sort_position'
       AND table_name IN ('todos', 'goals', 'affirmations'))
  + (to_regclass('public.habit_top_level_order') IS NOT NULL)::int
  + (to_regprocedure('public.reorder_open_todos(uuid,uuid[])') IS NOT NULL)::int
  + (to_regprocedure('public.reorder_habit_collection_members(uuid,uuid,uuid[])') IS NOT NULL)::int) = 6
  THEN 'Fertig: Tool-Reihenfolge angelegt (6 von 6)'
  ELSE 'NICHT angelegt - die Fehlermeldung oben lesen'
END AS ergebnis;
