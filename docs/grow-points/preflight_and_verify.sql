-- Grow Points V2: checks before and after the migrations. READ-ONLY (except the optional template at the end,
-- which is commented out). Run each block on its own in the Supabase SQL editor.

-- =========================================================================================================
-- BEFORE (save the results)
-- =========================================================================================================

-- B1. Legacy functions as they are now (should be the versions from 2026-12-06).
select p.oid::regprocedure as function, md5(pg_get_functiondef(p.oid)) as definition_hash
from pg_proc p
where p.pronamespace = 'public'::regnamespace
  and p.proname in ('award_video_watch_point', 'award_feedback_points', 'prevent_profile_sensitive_changes')
order by 1;

-- B2. Trigger on profiles (expected now: BEFORE UPDATE).
select tgname, pg_get_triggerdef(oid) as definition
from pg_trigger
where tgrelid = 'public.profiles'::regclass and not tgisinternal;

-- B3. V2 objects must not exist yet (expected: no rows).
select 'function' as kind, proname as name from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in ('grow_points_grant', 'grow_points_award_video', 'grow_points_award_feedback',
                  'grow_coins_convert', 'grow_points_revoke', 'grow_points_day_start')
union all
select 'table', relname from pg_class
where relnamespace = 'public'::regnamespace and relname in ('grow_wallets', 'grow_coin_ledger', 'grow_point_rejections');

-- B4. Profiles whose balance differs from the points log (did anyone use the hole?).
select p.id, p.grow_points, coalesce(sum(l.points), 0) as log_sum
from public.profiles p
left join public.grow_points_log l on l.user_id = p.id
group by p.id
having p.grow_points <> coalesce(sum(l.points), 0)
order by abs(p.grow_points - coalesce(sum(l.points), 0)) desc;

-- =========================================================================================================
-- AFTER (every row must show ok = true)
-- =========================================================================================================

with checks(check_name, ok) as (
  values
    ('trigger protects insert and update',
      exists (select 1 from pg_trigger
              where tgname = 'prevent_profile_sensitive_changes_trigger'
                and pg_get_triggerdef(oid) ilike '%BEFORE INSERT OR UPDATE ON public.profiles%')),
    ('anon has no rights on profiles',
      not has_table_privilege('anon', 'public.profiles', 'select,insert,update,delete')),
    ('legacy video RPC callable by app',
      has_function_privilege('authenticated', 'public.award_video_watch_point(text)', 'execute')),
    ('legacy feedback RPC callable by app',
      has_function_privilege('authenticated', 'public.award_feedback_points()', 'execute')),
    ('grow_points_grant exists',
      to_regprocedure('public.grow_points_grant(uuid,text,integer,text,integer,text,text,jsonb)') is not null),
    ('grow_points_grant NOT callable by app',
      not has_function_privilege('authenticated', 'public.grow_points_grant(uuid,text,integer,text,integer,text,text,jsonb)', 'execute')
      and not has_function_privilege('anon', 'public.grow_points_grant(uuid,text,integer,text,integer,text,text,jsonb)', 'execute')),
    ('grow_coins_convert NOT callable by app',
      not has_function_privilege('authenticated', 'public.grow_coins_convert(uuid,integer,text,integer,integer)', 'execute')),
    ('grow_points_revoke NOT callable by app',
      not has_function_privilege('authenticated', 'public.grow_points_revoke(uuid,text)', 'execute')),
    ('award helpers NOT callable by app',
      not has_function_privilege('authenticated', 'public.grow_points_award_video(uuid,uuid)', 'execute')
      and not has_function_privilege('authenticated', 'public.grow_points_award_feedback(uuid,integer)', 'execute')),
    ('wallet/coin/rejection tables have RLS',
      (select count(*) from pg_class
       where relnamespace = 'public'::regnamespace and relrowsecurity
         and relname in ('grow_wallets', 'grow_coin_ledger', 'grow_point_rejections')) = 3),
    ('wallet/coin/rejection tables closed to app',
      not has_table_privilege('authenticated', 'public.grow_wallets', 'select,insert,update,delete')
      and not has_table_privilege('authenticated', 'public.grow_coin_ledger', 'select,insert,update,delete')
      and not has_table_privilege('authenticated', 'public.grow_point_rejections', 'select,insert,update,delete')),
    ('grow_points_log has V2 columns',
      (select count(*) from information_schema.columns
       where table_schema = 'public' and table_name = 'grow_points_log'
         and column_name in ('idempotency_key', 'ref_type', 'ref_id', 'status', 'metadata', 'revoked_at', 'revoked_reason')) = 7),
    ('leitfragen_answers has quality columns',
      (select count(*) from information_schema.columns
       where table_schema = 'public' and table_name = 'leitfragen_answers'
         and column_name in ('quality_status', 'quality_reason', 'quality_checked_at', 'awarded_at')) = 4)
)
select check_name, ok from checks;

-- =========================================================================================================
-- OPTIONAL: test the coin conversion with YOUR OWN test account (writes data, so commented out).
-- Moves your points 3 days into the past so they leave the 48 h hold period. Replace the UUID first.
-- =========================================================================================================

-- update public.grow_points_log
-- set created_at = created_at - interval '3 days'
-- where user_id = '00000000-0000-0000-0000-000000000000'
--   and created_at > now() - interval '3 days';
