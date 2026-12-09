-- Rückbau Lauf-Tool V1: entfernt alles, was diese Migrationen angelegt haben.
--   20261203120000_add_run_activities.sql
--   20261204120000_link_run_activities_to_training_sessions.sql
--   20261218120000_link_run_activities_to_training_sessions_v2.sql
-- Bestehende Tabellen (training_sessions, training_sessions_v2 usw.) bleiben unberührt. Die Verknüpfung zeigt nur
-- von run_activities auf die Trainingseinheiten, eingetragene Laufeinheiten bleiben also erhalten.
-- Achtung: Die importierten Läufe gehen verloren. Sie lassen sich nach einem erneuten
-- Einspielen aus Apple Health / Health Connect wieder importieren (letzte 30 Tage).
begin;

drop index if exists public.run_activities_training_session_v2_id_key;
alter table if exists public.run_activities drop column if exists training_session_v2_id;
drop index if exists public.run_activities_training_session_id_key;
alter table if exists public.run_activities drop column if exists training_session_id;
drop table if exists public.run_activities;

commit;
