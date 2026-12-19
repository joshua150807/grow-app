-- Admin analytics V2: tool usage events via /v1 and fast aggregation.
--
-- public.tool_usage_events was created outside the repo migrations (SQL editor). This migration
-- only makes sure it exists with the columns the API reads and adds indexes. Existing rows,
-- policies (old app versions still insert directly with their own user_id) and grants stay.

CREATE TABLE IF NOT EXISTS public.tool_usage_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tool_id text NOT NULL,
  tool_title text,
  event_type text NOT NULL,
  duration_seconds integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tool_usage_events ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- New tracked ids (mentor, feed, community, social) are checked by the API. An old check
-- constraint that lists the allowed tool ids would reject them, so it is removed.
DO $$
DECLARE
  item record;
BEGIN
  FOR item IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'public.tool_usage_events'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%tool_id%'
  LOOP
    EXECUTE format('ALTER TABLE public.tool_usage_events DROP CONSTRAINT %I', item.conname);
  END LOOP;
END $$;

-- A table created here (fresh environment) gets the same protection as the original:
-- RLS on, every user only sees and writes own rows.
ALTER TABLE public.tool_usage_events ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'tool_usage_events') THEN
    CREATE POLICY "Tool usage events insert own" ON public.tool_usage_events
      FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
    CREATE POLICY "Tool usage events select own" ON public.tool_usage_events
      FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS tool_usage_events_created_idx
  ON public.tool_usage_events (created_at DESC);
CREATE INDEX IF NOT EXISTS tool_usage_events_tool_created_idx
  ON public.tool_usage_events (tool_id, created_at DESC);
CREATE INDEX IF NOT EXISTS tool_usage_events_user_created_idx
  ON public.tool_usage_events (user_id, created_at DESC);
