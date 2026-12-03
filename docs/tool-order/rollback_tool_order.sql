-- Notfall-Rückbau der Tool-Reihenfolge (Migrationen 20261206120000 bis 20261206150000).
-- Entfernt nur, was diese Migrationen angelegt haben: Spalten sort_position (inkl. Indizes und
-- Checks), die Tabelle habit_top_level_order, die Trigger und die Reorder-Funktionen.
-- Bestehende Todos, Ziele, Affirmationen, Habits und Sammlungen bleiben erhalten; verloren geht
-- nur die manuell gespeicherte Reihenfolge. Danach lassen sich die Migrationen erneut einspielen.
-- Ausführen in einer Transaktion: begin; <Inhalt> commit;

DROP FUNCTION IF EXISTS public.reorder_habit_collection_members(uuid, uuid, uuid[]);
DROP FUNCTION IF EXISTS public.reorder_habit_top_level_open_items(uuid, integer, date, jsonb);
DROP FUNCTION IF EXISTS public.reorder_affirmations(uuid, uuid[]);
DROP FUNCTION IF EXISTS public.reorder_open_goals(uuid, text, uuid[]);
DROP FUNCTION IF EXISTS public.reorder_open_todos(uuid, uuid[]);

DROP TRIGGER IF EXISTS goals_reset_sort_position_on_completion_or_category_change ON public.goals;
DROP TRIGGER IF EXISTS todos_reset_sort_position_on_completion_change ON public.todos;
DROP FUNCTION IF EXISTS public.reset_goal_sort_position_on_completion_or_category_change();
DROP FUNCTION IF EXISTS public.reset_todo_sort_position_on_completion_change();

DROP TABLE IF EXISTS public.habit_top_level_order;

-- Entfernt auch die zugehörigen Indizes und Check-Constraints.
ALTER TABLE public.affirmations DROP COLUMN IF EXISTS sort_position;
ALTER TABLE public.goals DROP COLUMN IF EXISTS sort_position;
ALTER TABLE public.todos DROP COLUMN IF EXISTS sort_position;

-- Falls die Migrationen über die CLI eingespielt wurden: Journal-Einträge entfernen.
DO $$
BEGIN
  IF to_regclass('supabase_migrations.schema_migrations') IS NOT NULL THEN
    DELETE FROM supabase_migrations.schema_migrations
    WHERE version IN ('20261206120000', '20261206130000', '20261206140000', '20261206150000');
  END IF;
END
$$;
