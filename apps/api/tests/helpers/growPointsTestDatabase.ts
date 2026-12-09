/**
 * Shared database stubs for the Grow Points migrations (production state checked 2026-12-06).
 */
/**
 * Mirror of the production state checked on 2026-12-06: profiles with an own-row UPDATE policy and table-wide
 * grants, the old prevent_profile_sensitive_changes trigger and the two award RPCs without caps.
 */
export const PRODUCTION_PROFILE_POINTS_STATE = `
  create schema if not exists auth;
  do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
  do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
  create or replace function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  create or replace function auth.role() returns text language sql stable as $$
    select nullif(current_setting('request.jwt.claim.role', true), '')::text
  $$;
  grant usage on schema auth, public to anon, authenticated;
  grant execute on function auth.uid(), auth.role() to anon, authenticated;

  drop table if exists public.grow_points_log, public.video_views, public.leitfragen_answers, public.profiles cascade;
  drop function if exists public.award_feedback_points();
  drop function if exists public.award_video_watch_point(text);
  drop function if exists public.prevent_profile_sensitive_changes();

  create table public.profiles (
    id uuid primary key, username text, role text default 'user', grow_points integer default 0,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now()
  );
  alter table public.profiles enable row level security;
  create policy "Users can insert own profile" on public.profiles for insert to authenticated with check (auth.uid() = id);
  create policy "Users can read own profile" on public.profiles for select to authenticated using (auth.uid() = id);
  create policy "Users can update own profile" on public.profiles for update to authenticated
    using (auth.uid() = id) with check (auth.uid() = id);
  grant all on table public.profiles to anon, authenticated;

  create table public.leitfragen_answers (
    id uuid primary key default gen_random_uuid(), user_id uuid not null, question_key text not null,
    answer text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
    constraint leitfragen_answers_user_question_unique unique (user_id, question_key)
  );
  grant all on table public.leitfragen_answers to anon, authenticated;

  create table public.grow_points_log (
    id uuid primary key default gen_random_uuid(), user_id uuid, points integer not null, reason text not null,
    created_at timestamptz not null default now(), source text default 'unknown'
  );
  alter table public.grow_points_log enable row level security;
  create policy "Grow points log owner read" on public.grow_points_log for select to authenticated using (auth.uid() = user_id);
  grant select on table public.grow_points_log to authenticated;

  create table public.video_views (
    user_id uuid not null, video_id uuid not null, progress_percent numeric, points_awarded boolean default false,
    primary key (user_id, video_id)
  );

  create function public.prevent_profile_sensitive_changes() returns trigger
  language plpgsql security definer set search_path to 'public' as $function$
  begin
    if old.id is distinct from new.id then raise exception 'Not allowed to change profile id'; end if;
    if old.role is distinct from new.role then
      if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin', 'ceo')) then
        raise exception 'Not allowed to change role';
      end if;
    end if;
    if old.created_at is distinct from new.created_at then new.created_at := old.created_at; end if;
    return new;
  end;
  $function$;
  create trigger prevent_profile_sensitive_changes_trigger before update on public.profiles
    for each row execute function public.prevent_profile_sensitive_changes();

  create function public.award_feedback_points() returns boolean
  language plpgsql security definer set search_path to 'public' as $function$
  declare current_user_id uuid;
  begin
    current_user_id := auth.uid();
    if current_user_id is null then raise exception 'Not authenticated'; end if;
    update public.profiles set grow_points = coalesce(grow_points, 0) + 5 where id = current_user_id;
    insert into public.grow_points_log (user_id, points, reason) values (current_user_id, 5, 'feedback_sent');
    return true;
  end;
  $function$;
  create function public.award_video_watch_point(input_video_id text) returns boolean
  language plpgsql security definer set search_path to 'public' as $function$
  begin
    update public.profiles set grow_points = coalesce(grow_points, 0) + 1 where id = auth.uid();
    return true;
  end;
  $function$;
  grant execute on function public.award_feedback_points(), public.award_video_watch_point(text) to authenticated;
`;

/** Extra production tables the V2 ledger functions read (columns as used by the app and backend). */
export const GROW_POINTS_V2_EXTRA_STATE = `
  drop table if exists public.videos, public.feedback cascade;
  create table public.videos (id uuid primary key default gen_random_uuid(), title text, is_active boolean not null default true);
  create table public.feedback (
    id uuid primary key default gen_random_uuid(), user_id uuid, feedback_type text, importance integer,
    message text, created_at timestamptz not null default now()
  );
`;

export const GROW_POINTS_TEARDOWN = `
  drop function if exists public.award_feedback_points();
  drop function if exists public.award_video_watch_point(text);
  drop function if exists public.grow_points_grant(uuid, text, integer, text, integer, text, text, jsonb);
  drop function if exists public.grow_points_award_video(uuid, uuid);
  drop function if exists public.grow_points_award_feedback(uuid, integer);
  drop function if exists public.grow_coins_convert(uuid, integer, text, integer, integer);
  drop function if exists public.grow_points_revoke(uuid, text);
  drop function if exists public.grow_points_day_start();
  drop table if exists public.grow_points_log, public.video_views, public.leitfragen_answers, public.profiles,
    public.videos, public.feedback, public.grow_point_rejections, public.grow_wallets, public.grow_coin_ledger,
    public.grow_point_rejections_rolled_back, public.grow_wallets_rolled_back, public.grow_coin_ledger_rolled_back cascade;
  drop function if exists public.prevent_profile_sensitive_changes();
`;
