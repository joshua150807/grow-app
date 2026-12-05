-- Offline-Plan OFF-3: Prüfabfragen für die Training-Tabellen.
-- Nur lesend (SELECT auf System-Kataloge), ändert nichts.
-- Im Supabase SQL Editor ausführen; jeden Block einzeln oder alles zusammen.

-- 1) Spalten, Typen und Defaults
--    Erwartung: training_sessions.id = uuid mit Default gen_random_uuid()
--               performed_at = timestamptz (Default now() ist ok)
select table_name, column_name, data_type, column_default, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name in ('training_sessions', 'training_session_exercises')
order by table_name, ordinal_position;

-- 2) Primärschlüssel, Unique-Constraints und Foreign Keys (inkl. ON DELETE)
select conrelid::regclass as table_name, conname, contype,
       pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid in ('public.training_sessions'::regclass,
                   'public.training_session_exercises'::regclass)
order by table_name, contype;

-- 3) Ist RLS aktiv?
--    Erwartung: rls_enabled = true für beide Tabellen
select relname as table_name, relrowsecurity as rls_enabled, relforcerowsecurity as rls_forced
from pg_class
where oid in ('public.training_sessions'::regclass,
              'public.training_session_exercises'::regclass);

-- 4) RLS-Policies
--    Erwartung training_sessions INSERT: with_check enthält user_id = auth.uid()
--    Erwartung training_session_exercises INSERT: prüft, dass die session dem Nutzer gehört
select tablename, policyname, cmd, roles, qual as using_expr, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('training_sessions', 'training_session_exercises')
order by tablename, cmd;

-- 5) Darf die Rolle "authenticated" id und performed_at beim INSERT setzen?
--    Erwartung: alle drei Zeilen = true
select
  has_table_privilege('authenticated', 'public.training_sessions', 'INSERT') as table_insert,
  has_column_privilege('authenticated', 'public.training_sessions', 'id', 'INSERT') as id_insert,
  has_column_privilege('authenticated', 'public.training_sessions', 'performed_at', 'INSERT') as performed_at_insert;

-- 6) Trigger, die id oder performed_at überschreiben könnten
--    Erwartung: keine Trigger, die performed_at beim INSERT auf now() setzen
select event_object_table as table_name, trigger_name, action_timing,
       event_manipulation, action_statement
from information_schema.triggers
where event_object_schema = 'public'
  and event_object_table in ('training_sessions', 'training_session_exercises')
order by table_name, trigger_name;

-- 7) Kurzer Gesundheitscheck: gibt es schon doppelte Sessions (gleiche Zeit, gleicher Nutzer)?
select user_id, performed_at, count(*) as duplicates
from public.training_sessions
group by user_id, performed_at
having count(*) > 1
order by duplicates desc
limit 20;
