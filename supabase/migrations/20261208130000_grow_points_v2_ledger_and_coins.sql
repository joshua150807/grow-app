-- Grow Points V2: server-side ledger, per-action daily limits, Grow Coins.
--
-- Builds on 20261208125000_protect_profile_grow_points.sql (trusted-write flag 'grow.points_write').
--
-- * public.grow_points_log stays the one points ledger (the statistics read it). New columns make every
--   award idempotent (idempotency_key), traceable (ref_type/ref_id/metadata) and revocable (status).
-- * public.grow_points_grant(...) is the only place that books points. It serialises per user, enforces the
--   per-action daily points limit (Berlin calendar day), writes the ledger row and keeps profiles.grow_points
--   in sync in the same transaction. Only the backend (server-side pg connection) may call it.
-- * public.grow_points_award_video / grow_points_award_feedback hold the rules shared by the backend and the
--   legacy RPCs that old app builds still call (award_video_watch_point, award_feedback_points).
-- * public.grow_coins_convert(...) converts available points (older than the hold period) into Grow Coins.
-- * public.grow_points_revoke(...) cancels a fraudulent award (ops/admin via backend only).
-- * New tables grow_wallets, grow_coin_ledger, grow_point_rejections are backend-only (RLS on, no app grants).
-- * leitfragen_answers gets quality/award columns for the backend Leitfragen endpoint.
--
-- Idempotent.

-- ---------------------------------------------------------------------------------------------------------
-- Ledger
-- ---------------------------------------------------------------------------------------------------------

begin;

create table if not exists public.grow_points_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  points integer not null,
  reason text not null,
  created_at timestamptz not null default now(),
  source text default 'unknown'
);

alter table public.grow_points_log enable row level security;
alter table public.grow_points_log add column if not exists idempotency_key text;
alter table public.grow_points_log add column if not exists ref_type text;
alter table public.grow_points_log add column if not exists ref_id text;
alter table public.grow_points_log add column if not exists status text not null default 'granted';
alter table public.grow_points_log add column if not exists metadata jsonb;
alter table public.grow_points_log add column if not exists revoked_at timestamptz;
alter table public.grow_points_log add column if not exists revoked_reason text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.grow_points_log'::regclass and conname = 'grow_points_log_status_check'
  ) then
    alter table public.grow_points_log
      add constraint grow_points_log_status_check check (status in ('granted', 'revoked'));
  end if;
end
$$;

create unique index if not exists grow_points_log_idempotency_key_unique
  on public.grow_points_log (idempotency_key) where idempotency_key is not null;
create index if not exists grow_points_log_user_reason_created_idx
  on public.grow_points_log (user_id, reason, created_at desc);

drop policy if exists "Grow points log owner read" on public.grow_points_log;
create policy "Grow points log owner read" on public.grow_points_log
  for select to authenticated using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------------------------------------
-- Backend-only tables
-- ---------------------------------------------------------------------------------------------------------

create table if not exists public.grow_point_rejections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  action text not null,
  reason_code text not null,
  metadata jsonb,
  created_at timestamptz not null default now()
);
create index if not exists grow_point_rejections_user_created_idx
  on public.grow_point_rejections (user_id, created_at desc);
create index if not exists grow_point_rejections_action_created_idx
  on public.grow_point_rejections (action, reason_code, created_at desc);

create table if not exists public.grow_wallets (
  user_id uuid primary key,
  coins_balance integer not null default 0 check (coins_balance >= 0),
  lifetime_coins integer not null default 0 check (lifetime_coins >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.grow_coin_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  coins integer not null check (coins <> 0),
  reason text not null,
  points_spent integer,
  idempotency_key text not null,
  metadata jsonb,
  created_at timestamptz not null default now(),
  constraint grow_coin_ledger_user_idempotency_unique unique (user_id, idempotency_key)
);
create index if not exists grow_coin_ledger_user_created_idx on public.grow_coin_ledger (user_id, created_at desc);

alter table public.grow_point_rejections enable row level security;
alter table public.grow_wallets enable row level security;
alter table public.grow_coin_ledger enable row level security;

do $$
declare
  app_role text;
begin
  foreach app_role in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = app_role) then
      execute format('revoke all on table public.grow_point_rejections, public.grow_wallets, public.grow_coin_ledger from %I', app_role);
    end if;
  end loop;
end
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Leitfragen quality columns
-- ---------------------------------------------------------------------------------------------------------

do $$
begin
  if to_regclass('public.leitfragen_answers') is null then
    raise notice 'public.leitfragen_answers does not exist, skipping quality columns.';
    return;
  end if;
  alter table public.leitfragen_answers add column if not exists quality_status text;
  alter table public.leitfragen_answers add column if not exists quality_reason text;
  alter table public.leitfragen_answers add column if not exists quality_checked_at timestamptz;
  alter table public.leitfragen_answers add column if not exists awarded_at timestamptz;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.leitfragen_answers'::regclass and conname = 'leitfragen_answers_quality_status_check'
  ) then
    alter table public.leitfragen_answers add constraint leitfragen_answers_quality_status_check
      check (quality_status is null or quality_status in ('approved', 'rejected'));
  end if;
end
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------------------------------------

create or replace function public.grow_points_day_start()
returns timestamptz
language sql
stable
set search_path to 'public'
as $$
  select date_trunc('day', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin'
$$;

create or replace function public.grow_points_grant(
  p_user_id uuid,
  p_reason text,
  p_points integer,
  p_idempotency_key text,
  p_daily_points_limit integer default null,
  p_ref_type text default null,
  p_ref_id text default null,
  p_metadata jsonb default null
)
returns table (awarded boolean, points integer, status text, log_id uuid)
language plpgsql
security definer
set search_path to 'public'
as $function$
#variable_conflict use_column
declare
  used_today integer;
  award integer;
  new_log_id uuid;
begin
  if p_user_id is null or p_reason is null or length(trim(p_reason)) = 0
     or p_idempotency_key is null or length(p_idempotency_key) = 0
     or p_points is null or p_points <= 0 then
    return query select false, 0, 'invalid'::text, null::uuid;
    return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('grow_points:' || p_user_id::text, 0));

  if exists (select 1 from public.grow_points_log l where l.idempotency_key = p_idempotency_key) then
    return query select false, 0, 'duplicate'::text, null::uuid;
    return;
  end if;

  award := p_points;
  if p_daily_points_limit is not null then
    select coalesce(sum(l.points), 0)
    into used_today
    from public.grow_points_log l
    where l.user_id = p_user_id
      and l.reason = p_reason
      and l.points > 0
      and l.status = 'granted'
      and l.created_at >= public.grow_points_day_start();

    award := least(p_points, p_daily_points_limit - used_today);
    if award <= 0 then
      return query select false, 0, 'daily_limit'::text, null::uuid;
      return;
    end if;
  end if;

  perform set_config('grow.points_write', 'on', true);

  insert into public.grow_points_log (user_id, points, reason, source, idempotency_key, ref_type, ref_id, metadata)
  values (p_user_id, award, p_reason, 'api_v2', p_idempotency_key, p_ref_type, p_ref_id, p_metadata)
  returning id into new_log_id;

  update public.profiles
  set grow_points = coalesce(grow_points, 0) + award
  where id = p_user_id;

  return query select true, award, 'granted'::text, new_log_id;
end;
$function$;

create or replace function public.grow_points_award_video(p_user_id uuid, p_video_id uuid)
returns table (awarded boolean, points integer, status text)
language plpgsql
security definer
set search_path to 'public'
as $function$
#variable_conflict use_column
declare
  grant_result record;
begin
  if p_user_id is null or p_video_id is null then
    return query select false, 0, 'invalid'::text;
    return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('grow_points:' || p_user_id::text, 0));

  if exists (
    select 1 from public.video_views v
    where v.user_id = p_user_id and v.video_id = p_video_id and v.points_awarded = true
  ) then
    return query select false, 0, 'duplicate'::text;
    return;
  end if;

  if not exists (select 1 from public.videos v where v.id = p_video_id and v.is_active is true) then
    return query select false, 0, 'video_not_found'::text;
    return;
  end if;

  select * into grant_result
  from public.grow_points_grant(
    p_user_id, 'video_watched', 1,
    'video_watched:' || p_user_id::text || ':' || p_video_id::text,
    30, 'video', p_video_id::text, null
  );

  if not grant_result.awarded then
    return query select false, 0, grant_result.status;
    return;
  end if;

  insert into public.video_views (user_id, video_id, progress_percent, points_awarded)
  values (p_user_id, p_video_id, 0.8, true)
  on conflict (user_id, video_id)
  do update set
    progress_percent = greatest(coalesce(public.video_views.progress_percent, 0), 0.8),
    points_awarded = true;

  return query select true, grant_result.points, 'granted'::text;
end;
$function$;

create or replace function public.grow_points_award_feedback(p_user_id uuid, p_min_length integer default 20)
returns table (awarded boolean, points integer, status text)
language plpgsql
security definer
set search_path to 'public'
as $function$
#variable_conflict use_column
declare
  candidate_id uuid;
  grant_result record;
begin
  if p_user_id is null then
    return query select false, 0, 'invalid'::text;
    return;
  end if;

  select f.id
  into candidate_id
  from public.feedback f
  where f.user_id = p_user_id
    and f.created_at >= now() - interval '10 minutes'
    and char_length(trim(coalesce(f.message, ''))) >= p_min_length
    and not exists (
      select 1 from public.grow_points_log l where l.idempotency_key = 'feedback_sent:' || f.id::text
    )
  order by f.created_at desc
  limit 1;

  if candidate_id is null then
    return query select false, 0, 'no_feedback'::text;
    return;
  end if;

  select * into grant_result
  from public.grow_points_grant(
    p_user_id, 'feedback_sent', 5, 'feedback_sent:' || candidate_id::text, 15, 'feedback', candidate_id::text, null
  );

  return query select grant_result.awarded, grant_result.points, grant_result.status;
end;
$function$;

-- Legacy RPCs for old app builds: same signatures and return values, now with the shared rules and limits.
create or replace function public.award_feedback_points()
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  current_user_id uuid := auth.uid();
  result record;
begin
  if current_user_id is null then
    raise exception 'Not authenticated';
  end if;
  select * into result from public.grow_points_award_feedback(current_user_id, 20);
  return coalesce(result.awarded, false);
end;
$function$;

create or replace function public.award_video_watch_point(input_video_id text)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  current_user_id uuid := auth.uid();
  result record;
begin
  if current_user_id is null then
    raise exception 'Not authenticated';
  end if;
  select * into result from public.grow_points_award_video(current_user_id, input_video_id::uuid);
  return coalesce(result.awarded, false);
end;
$function$;

create or replace function public.grow_coins_convert(
  p_user_id uuid,
  p_coins integer,
  p_idempotency_key text,
  p_points_per_coin integer,
  p_hold_hours integer
)
returns table (status text, coins_balance integer, points_balance integer, available_points integer)
language plpgsql
security definer
set search_path to 'public'
as $function$
#variable_conflict use_column
declare
  balance integer;
  pending integer;
  available integer;
  needed integer;
  wallet_coins integer;
begin
  if p_user_id is null or p_coins is null or p_coins <= 0 or p_coins > 1000
     or p_points_per_coin is null or p_points_per_coin <= 0
     or p_idempotency_key is null or length(p_idempotency_key) = 0 then
    return query select 'invalid'::text, 0, 0, 0;
    return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('grow_points:' || p_user_id::text, 0));

  select coalesce(p.grow_points, 0) into balance from public.profiles p where p.id = p_user_id for update;
  if not found then
    return query select 'profile_not_found'::text, 0, 0, 0;
    return;
  end if;

  select coalesce(sum(l.points), 0)::integer
  into pending
  from public.grow_points_log l
  where l.user_id = p_user_id
    and l.points > 0
    and l.status = 'granted'
    and l.created_at > now() - make_interval(hours => greatest(coalesce(p_hold_hours, 0), 0));

  available := greatest(0, balance - pending);

  if exists (
    select 1 from public.grow_coin_ledger c where c.user_id = p_user_id and c.idempotency_key = p_idempotency_key
  ) then
    select coalesce(w.coins_balance, 0) into wallet_coins from public.grow_wallets w where w.user_id = p_user_id;
    return query select 'duplicate'::text, coalesce(wallet_coins, 0), balance, available;
    return;
  end if;

  needed := p_coins * p_points_per_coin;
  if available < needed then
    select coalesce(w.coins_balance, 0) into wallet_coins from public.grow_wallets w where w.user_id = p_user_id;
    return query select 'insufficient_points'::text, coalesce(wallet_coins, 0), balance, available;
    return;
  end if;

  perform set_config('grow.points_write', 'on', true);

  insert into public.grow_points_log (user_id, points, reason, source, idempotency_key, ref_type, metadata)
  values (
    p_user_id, -needed, 'coin_conversion', 'api_v2',
    'coin_conversion:' || p_user_id::text || ':' || p_idempotency_key, 'grow_coins',
    jsonb_build_object('coins', p_coins, 'points_per_coin', p_points_per_coin)
  );

  update public.profiles set grow_points = balance - needed where id = p_user_id;

  insert into public.grow_coin_ledger (user_id, coins, reason, points_spent, idempotency_key)
  values (p_user_id, p_coins, 'points_conversion', needed, p_idempotency_key);

  insert into public.grow_wallets (user_id, coins_balance, lifetime_coins, updated_at)
  values (p_user_id, p_coins, p_coins, now())
  on conflict (user_id) do update set
    coins_balance = public.grow_wallets.coins_balance + excluded.coins_balance,
    lifetime_coins = public.grow_wallets.lifetime_coins + excluded.lifetime_coins,
    updated_at = now()
  returning public.grow_wallets.coins_balance into wallet_coins;

  return query select 'converted'::text, wallet_coins, balance - needed, available - needed;
end;
$function$;

create or replace function public.grow_points_revoke(p_log_id uuid, p_reason text)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  entry record;
begin
  select l.id, l.user_id, l.points into entry
  from public.grow_points_log l
  where l.id = p_log_id and l.status = 'granted' and l.points > 0
  for update;

  if not found then
    return false;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('grow_points:' || entry.user_id::text, 0));
  perform set_config('grow.points_write', 'on', true);

  update public.grow_points_log
  set status = 'revoked', revoked_at = now(), revoked_reason = left(coalesce(p_reason, ''), 500)
  where id = entry.id;

  update public.profiles
  set grow_points = greatest(0, coalesce(grow_points, 0) - entry.points)
  where id = entry.user_id;

  return true;
end;
$function$;

-- Only the backend may call the new functions. Supabase grants EXECUTE on new public functions to anon and
-- authenticated by default, so revoke explicitly. The legacy RPCs keep their existing grants.
do $$
declare
  app_role text;
  fn text;
begin
  foreach fn in array array[
    'public.grow_points_day_start()',
    'public.grow_points_grant(uuid, text, integer, text, integer, text, text, jsonb)',
    'public.grow_points_award_video(uuid, uuid)',
    'public.grow_points_award_feedback(uuid, integer)',
    'public.grow_coins_convert(uuid, integer, text, integer, integer)',
    'public.grow_points_revoke(uuid, text)'
  ] loop
    execute format('revoke all on function %s from public', fn);
    foreach app_role in array array['anon', 'authenticated'] loop
      if exists (select 1 from pg_roles where rolname = app_role) then
        execute format('revoke all on function %s from %I', fn, app_role);
      end if;
    end loop;
  end loop;
end
$$;

commit;
