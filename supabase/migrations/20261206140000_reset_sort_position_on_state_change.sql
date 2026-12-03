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
