-- Protect public.profiles.grow_points and cap the legacy feedback award.
--
-- Production state before this migration (checked 2026-12-06):
--   * policy "Users can update own profile": UPDATE to authenticated using/with check (auth.uid() = id),
--     plus table-wide INSERT/UPDATE grants for anon and authenticated on public.profiles.
--   * trigger prevent_profile_sensitive_changes_trigger only protected id, role and created_at
--     -> any signed-in user could set their own grow_points to any value
--        (supabase.from('profiles').update({ grow_points: 999999 })), and insert their own profile with any value.
--   * public.award_feedback_points() had no limit and was not tied to a feedback row
--     -> endless +5 by calling the RPC in a loop.
--   * public.award_video_watch_point(text) deduplicates per (user, video) via public.video_views.
--   * Both award RPCs keep profiles.grow_points in sync themselves (no trigger does).
--
-- After this migration:
--   * app roles (JWT role anon/authenticated) cannot change grow_points directly; a new profile inserted by an
--     app role always starts with grow_points = 0,
--   * trusted writers opt in per transaction with set_config('grow.points_write', 'on', true). Only SECURITY
--     DEFINER functions in this repository do that; PostgREST exposes no way to call set_config,
--   * the backend (server-side pg connection, no JWT claims) is not affected,
--   * award_feedback_points awards at most 3 times per user and Berlin calendar day,
--   * award_video_watch_point no longer double-awards when two calls for the same video race,
--   * anon loses its (unused, RLS-blocked) table grants on profiles and leitfragen_answers.
--
-- Idempotent. Function bodies of the award RPCs are copied from production (only the additions are new).

begin;

create or replace function public.prevent_profile_sensitive_changes()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  is_app_role boolean := coalesce(auth.role(), '') in ('anon', 'authenticated');
  is_trusted_points_write boolean := coalesce(current_setting('grow.points_write', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    if is_app_role and not is_trusted_points_write then
      new.grow_points := 0;
    end if;
    return new;
  end if;

  if old.id is distinct from new.id then
    raise exception 'Not allowed to change profile id';
  end if;

  if old.role is distinct from new.role then
    if not exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role in ('admin', 'ceo')
    ) then
      raise exception 'Not allowed to change role';
    end if;
  end if;

  if old.grow_points is distinct from new.grow_points and is_app_role and not is_trusted_points_write then
    raise exception 'Not allowed to change grow_points'
      using errcode = '42501';
  end if;

  if old.created_at is distinct from new.created_at then
    new.created_at := old.created_at;
  end if;

  return new;
end;
$function$;

drop trigger if exists prevent_profile_sensitive_changes_trigger on public.profiles;
create trigger prevent_profile_sensitive_changes_trigger
  before insert or update on public.profiles
  for each row execute function public.prevent_profile_sensitive_changes();

create or replace function public.award_feedback_points()
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  current_user_id uuid;
  awards_today integer;
begin
  current_user_id := auth.uid();

  if current_user_id is null then
    raise exception 'Not authenticated';
  end if;

  -- Serialise awards per user so parallel calls cannot pass the daily cap together.
  perform pg_advisory_xact_lock(hashtextextended('grow_points:' || current_user_id::text, 0));

  select count(*)
  into awards_today
  from public.grow_points_log
  where user_id = current_user_id
    and reason = 'feedback_sent'
    and created_at >= (date_trunc('day', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin');

  if awards_today >= 3 then
    return false;
  end if;

  perform set_config('grow.points_write', 'on', true);

  update public.profiles
  set grow_points = coalesce(grow_points, 0) + 5
  where id = current_user_id;

  insert into public.grow_points_log (
    user_id,
    points,
    reason
  )
  values (
    current_user_id,
    5,
    'feedback_sent'
  );

  return true;
end;
$function$;

create or replace function public.award_video_watch_point(input_video_id text)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  current_user_id uuid;
  target_video_id uuid;
  already_awarded boolean;
  affected_rows integer;
begin
  current_user_id := auth.uid();

  if current_user_id is null then
    raise exception 'Not authenticated';
  end if;

  target_video_id := input_video_id::uuid;

  select exists (
    select 1
    from public.video_views
    where user_id = current_user_id
      and video_id = target_video_id
      and points_awarded = true
  )
  into already_awarded;

  if already_awarded then
    return false;
  end if;

  insert into public.video_views (
    user_id,
    video_id,
    progress_percent,
    points_awarded
  )
  values (
    current_user_id,
    target_video_id,
    0.8,
    true
  )
  on conflict (user_id, video_id)
  do update set
    progress_percent = greatest(coalesce(public.video_views.progress_percent, 0), 0.8),
    points_awarded = true
  where public.video_views.points_awarded is distinct from true;

  -- New: a parallel call for the same video may have won the upsert in the meantime.
  get diagnostics affected_rows = row_count;
  if affected_rows = 0 then
    return false;
  end if;

  perform set_config('grow.points_write', 'on', true);

  update public.profiles
  set grow_points = coalesce(grow_points, 0) + 1
  where id = current_user_id;

  insert into public.grow_points_log (
    user_id,
    points,
    reason
  )
  values (
    current_user_id,
    1,
    'video_watched'
  );

  return true;
end;
$function$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table public.profiles from anon';
    if to_regclass('public.leitfragen_answers') is not null then
      execute 'revoke all on table public.leitfragen_answers from anon';
    end if;
  end if;
end
$$;

commit;
