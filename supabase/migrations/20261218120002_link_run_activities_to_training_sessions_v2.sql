-- Lauf-Tool V1, Ticket 4b: importierten Lauf einer Lauf-Einheit aus Training V2 zuordnen.
-- Das Backend legt dafür über den normalen V2-Speicherweg (POST /v1/training/sessions-Logik)
-- eine abgeschlossene Laufeinheit in public.training_sessions_v2 an und merkt sich hier,
-- welche Einheit zu welchem Lauf gehört. Rein additiv: keine bestehende Tabelle wird geändert.
-- Rückbau: docs/running/rollback_run_activities.sql
begin;

alter table public.run_activities
  add column training_session_v2_id uuid
  references public.training_sessions_v2(id) on delete set null;

-- Ein Lauf zählt für höchstens eine Einheit, eine Einheit hat höchstens einen Lauf.
create unique index run_activities_training_session_v2_id_key
  on public.run_activities (training_session_v2_id)
  where training_session_v2_id is not null;

commit;
