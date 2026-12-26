-- Remove the beta access code system. Registration is open and runs through the backend
-- (POST /v1/auth/registration/check and /v1/auth/registration/complete).
--
-- APPLY LAST: only after the API and the app version without the beta code field are rolled out.
-- Older app versions still call validate_beta_registration and complete_beta_registration, so
-- nobody can register with them any more once this migration has run. Login is not affected.
--
-- This permanently deletes public.beta_access_codes, including who redeemed which code.

-- The return type changes (three beta columns removed), so the function has to be recreated.
drop function if exists public.get_admin_overview_stats();

drop function if exists public.validate_beta_registration(text, text, text);
drop function if exists public.complete_beta_registration(text, uuid, text, text);
drop function if exists public.claim_beta_code(text, uuid);
drop function if exists public.get_admin_beta_codes(integer);

drop table if exists public.beta_access_codes;

create function public.get_admin_overview_stats()
returns table (
  total_users bigint,
  total_feedbacks bigint,
  total_views bigint,
  total_saves bigint,
  total_ratings bigint
)
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not exists (
    select 1
    from public.profiles
    where profiles.id = auth.uid()
      and profiles.role in ('ceo', 'admin')
  ) then
    raise exception 'Not allowed';
  end if;

  return query
  select
    (select count(*) from public.profiles)::bigint,
    (select count(*) from public.feedback)::bigint,
    (select count(*) from public.video_views)::bigint,
    (select count(*) from public.video_bookmarks)::bigint,
    (select count(*) from public.video_ratings)::bigint;
end;
$function$;

revoke all on function public.get_admin_overview_stats() from public, anon;
grant execute on function public.get_admin_overview_stats() to authenticated, service_role;

notify pgrst, 'reload schema';
