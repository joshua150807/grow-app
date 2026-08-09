-- Additive ordering foundation for todos, goals, affirmations, and habit top-level items.
-- Reorder mutation functions intentionally remain part of the later API/repository block.

ALTER TABLE public.todos
  ADD COLUMN sort_position integer;

ALTER TABLE public.todos
  ADD CONSTRAINT todos_sort_position_check
  CHECK (sort_position IS NULL OR sort_position >= 0);

WITH ranked_todos AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY user_id
      ORDER BY
        (due_at IS NULL) ASC,
        due_at ASC,
        created_at DESC,
        id ASC
    ) - 1 AS position
  FROM public.todos
  WHERE completed IS NOT TRUE
)
UPDATE public.todos AS todo
SET sort_position = ranked.position::integer
FROM ranked_todos AS ranked
WHERE todo.id = ranked.id;

UPDATE public.todos
SET sort_position = NULL
WHERE completed IS TRUE;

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

ALTER TABLE public.habit_top_level_order ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.habit_top_level_order FROM anon, authenticated;
GRANT SELECT ON TABLE public.habit_top_level_order TO authenticated;
GRANT ALL ON TABLE public.habit_top_level_order TO service_role;

CREATE POLICY "Grow habit top-level order select own"
  ON public.habit_top_level_order
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);
