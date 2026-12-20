-- Admin-Sortierung für Feedback: Reiter "Technisch" (Standard) / "Design" und Archiv.
--
-- Neue Feedbacks landen automatisch in "technical" und sind nicht archiviert. Nur das Backend
-- (/v1/admin/feedback, eigene Admin-/CEO-Prüfung, direkte Postgres-Verbindung) ändert die Felder.
-- Alte App-Builds schicken die Spalten nicht mit und bekommen die Defaults.

alter table public.feedback
  add column if not exists admin_category text not null default 'technical',
  add column if not exists archived_at timestamptz null;

alter table public.feedback
  drop constraint if exists feedback_admin_category_check;

alter table public.feedback
  add constraint feedback_admin_category_check
  check (admin_category in ('technical', 'design'));

-- Nutzer schreiben über die Supabase-API (Rolle anon/authenticated) in feedback. Sie dürfen
-- Kategorie und Archiv nicht selbst setzen, z. B. um ihr Feedback zu verstecken.
create or replace function public.feedback_protect_admin_triage()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.admin_category := 'technical';
      new.archived_at := null;
    else
      new.admin_category := old.admin_category;
      new.archived_at := old.archived_at;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists feedback_protect_admin_triage on public.feedback;

create trigger feedback_protect_admin_triage
  before insert or update on public.feedback
  for each row
  execute function public.feedback_protect_admin_triage();
