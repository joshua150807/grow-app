-- Harden public.grow_points_log.
--
-- The table was created outside the repository migrations during the beta. Production state before this
-- migration (checked 2026-12-03):
--   * policy "Allow grow points log insert during beta": INSERT to authenticated with check (auth.uid() = user_id)
--     -> any signed-in user could add points log entries for themselves and inflate "earned points" statistics,
--   * policy "Allow grow points log read during beta": SELECT to authenticated using (auth.uid() = user_id),
--   * table grants: anon and authenticated had ALL privileges (incl. UPDATE, DELETE, TRUNCATE).
--
-- Points are only awarded by the SECURITY DEFINER RPCs public.award_video_watch_point and
-- public.award_feedback_points, which write with their owner's privileges and do not need client grants.
-- The backend reads the log with its own server-side connection. After this migration:
--   * anon has no access,
--   * authenticated may only read its own rows (no insert, update, delete, truncate),
--   * the award RPCs and the backend keep working unchanged.
--
-- The migration is defensive and idempotent: it does nothing when the table does not exist (fresh
-- environments built only from repository migrations) and aborts when an award RPC is not SECURITY DEFINER,
-- because revoking client writes would then break point awards.

do $$
declare
  award_function record;
begin
  if to_regclass('public.grow_points_log') is null then
    raise notice 'public.grow_points_log does not exist, nothing to harden.';
    return;
  end if;

  for award_function in
    select p.proname, p.prosecdef
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('award_feedback_points', 'award_video_watch_point')
  loop
    if not award_function.prosecdef then
      raise exception 'public.% must be SECURITY DEFINER before client writes to public.grow_points_log are revoked.',
        award_function.proname;
    end if;
  end loop;

  execute 'alter table public.grow_points_log enable row level security';

  execute 'drop policy if exists "Allow grow points log insert during beta" on public.grow_points_log';
  execute 'drop policy if exists "Allow grow points log read during beta" on public.grow_points_log';
  execute 'drop policy if exists "Grow points log owner read" on public.grow_points_log';
  execute 'create policy "Grow points log owner read" on public.grow_points_log
    for select to authenticated using ((select auth.uid()) = user_id)';

  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table public.grow_points_log from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table public.grow_points_log from authenticated';
    execute 'grant select on table public.grow_points_log to authenticated';
  end if;
end
$$;
