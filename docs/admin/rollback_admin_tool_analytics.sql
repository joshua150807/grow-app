-- Rollback for 20270111120000_admin_tool_analytics.sql
-- Only removes the indexes. The table and its rows stay (old app versions write into it).
BEGIN;
DROP INDEX IF EXISTS public.tool_usage_events_created_idx;
DROP INDEX IF EXISTS public.tool_usage_events_tool_created_idx;
DROP INDEX IF EXISTS public.tool_usage_events_user_created_idx;
COMMIT;
