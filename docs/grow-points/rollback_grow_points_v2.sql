-- Rollback for Grow Points V2 (20261208130000_grow_points_v2_ledger_and_coins.sql).
--
-- Run in the Supabase SQL editor ONLY if Grow Points V2 has to be removed from the database.
-- First set GROW_POINTS_V2_ENABLED=false on every API service (the backend calls the functions dropped here).
--
-- What it does:
--   * The legacy RPCs award_video_watch_point / award_feedback_points go back to the versions of
--     20261208120000 (protected write, feedback capped at 3 per day). Old app builds keep working.
--   * All V2 functions are dropped, so nothing can award points or convert coins any more.
--   * NO data is deleted: grow_wallets, grow_coin_ledger and grow_point_rejections are renamed to
--     *_rolled_back and stay backend-only; the new columns on grow_points_log / leitfragen_answers stay
--     (old code ignores them). Points already granted stay on the profiles.
--   * The profile protection from 20261208120000 deliberately STAYS. It closes a real hole. Part B below
--     removes it too, only in a real emergency.
--
-- Tested locally in apps/api/tests/growPointsRollback.integration.test.ts.

-- =========================================================================================================
-- Part A: remove Grow Points V2 (keeps the profile protection)
-- =========================================================================================================

begin;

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

drop function if exists public.grow_coins_convert(uuid, integer, text, integer, integer);
drop function if exists public.grow_points_revoke(uuid, text);
drop function if exists public.grow_points_award_feedback(uuid, integer);
drop function if exists public.grow_points_award_video(uuid, uuid);
drop function if exists public.grow_points_grant(uuid, text, integer, text, integer, text, text, jsonb);
drop function if exists public.grow_points_day_start();

do $$
begin
  if to_regclass('public.grow_wallets') is not null then
    alter table public.grow_wallets rename to grow_wallets_rolled_back;
  end if;
  if to_regclass('public.grow_coin_ledger') is not null then
    alter table public.grow_coin_ledger rename to grow_coin_ledger_rolled_back;
  end if;
  if to_regclass('public.grow_point_rejections') is not null then
    alter table public.grow_point_rejections rename to grow_point_rejections_rolled_back;
  end if;
end
$$;

commit;

-- =========================================================================================================
-- Part B (EMERGENCY ONLY, run after Part A): remove the profile protection as well.
-- Restores the exact production definitions from before 20261208120000 (read out on 2026-12-06).
-- WARNING: afterwards every user can set profiles.grow_points again, and feedback points are unlimited.
-- Kept commented out on purpose. Remove the leading "-- " of each line only if you really need it.
-- =========================================================================================================

-- begin;
--
-- create or replace function public.prevent_profile_sensitive_changes()
-- returns trigger
-- language plpgsql
-- security definer
-- set search_path to 'public'
-- as $function$
-- begin
--   if old.id is distinct from new.id then
--     raise exception 'Not allowed to change profile id';
--   end if;
--
--   if old.role is distinct from new.role then
--     if not exists (
--       select 1
--       from public.profiles p
--       where p.id = auth.uid()
--         and p.role in ('admin', 'ceo')
--     ) then
--       raise exception 'Not allowed to change role';
--     end if;
--   end if;
--
--   if old.created_at is distinct from new.created_at then
--     new.created_at := old.created_at;
--   end if;
--
--   return new;
-- end;
-- $function$;
--
-- drop trigger if exists prevent_profile_sensitive_changes_trigger on public.profiles;
-- create trigger prevent_profile_sensitive_changes_trigger
--   before update on public.profiles
--   for each row execute function public.prevent_profile_sensitive_changes();
--
-- create or replace function public.award_feedback_points()
-- returns boolean
-- language plpgsql
-- security definer
-- set search_path to 'public'
-- as $function$
-- declare
--   current_user_id uuid;
-- begin
--   current_user_id := auth.uid();
--
--   if current_user_id is null then
--     raise exception 'Not authenticated';
--   end if;
--
--   update public.profiles
--   set grow_points = coalesce(grow_points, 0) + 5
--   where id = current_user_id;
--
--   insert into public.grow_points_log (user_id, points, reason)
--   values (current_user_id, 5, 'feedback_sent');
--
--   return true;
-- end;
-- $function$;
--
-- create or replace function public.award_video_watch_point(input_video_id text)
-- returns boolean
-- language plpgsql
-- security definer
-- set search_path to 'public'
-- as $function$
-- declare
--   current_user_id uuid;
--   target_video_id uuid;
--   already_awarded boolean;
-- begin
--   current_user_id := auth.uid();
--
--   if current_user_id is null then
--     raise exception 'Not authenticated';
--   end if;
--
--   target_video_id := input_video_id::uuid;
--
--   select exists (
--     select 1
--     from public.video_views
--     where user_id = current_user_id
--       and video_id = target_video_id
--       and points_awarded = true
--   )
--   into already_awarded;
--
--   if already_awarded then
--     return false;
--   end if;
--
--   insert into public.video_views (user_id, video_id, progress_percent, points_awarded)
--   values (current_user_id, target_video_id, 0.8, true)
--   on conflict (user_id, video_id)
--   do update set
--     progress_percent = greatest(coalesce(public.video_views.progress_percent, 0), 0.8),
--     points_awarded = true
--   where public.video_views.points_awarded is distinct from true;
--
--   update public.profiles
--   set grow_points = coalesce(grow_points, 0) + 1
--   where id = current_user_id;
--
--   insert into public.grow_points_log (user_id, points, reason)
--   values (current_user_id, 1, 'video_watched');
--
--   return true;
-- end;
-- $function$;
--
-- commit;
