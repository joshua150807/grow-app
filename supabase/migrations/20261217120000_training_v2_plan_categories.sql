-- Training V2: plan categories (Gym, Laufen, Regeneration).
--
-- Until now a user could have exactly one active (and one scheduled) plan. Plans now belong
-- to a category, and the "only one" rule applies per category: a gym plan and a running plan
-- may be active at the same time, two gym plans may not.
--
-- Additive for older app builds: every existing plan/template becomes 'gym' unless its
-- current revision clearly is a running or recovery plan, and the API keeps sending the old
-- response shape to clients that do not ask for categories.

alter table public.training_plans_v2
  add column category text not null default 'gym'
  constraint training_plans_v2_category_check check (category in ('gym', 'run', 'recovery'));

alter table public.training_templates_v2
  add column category text not null default 'gym'
  constraint training_templates_v2_category_check check (category in ('gym', 'run', 'recovery'));

-- Backfill: a revision without strength units is a running plan when it has run units, and a
-- recovery plan when it only has mobility/stretching/rest units.
update public.training_plans_v2 plan
set category = case
  when exists (select 1 from public.training_plan_units_v2 unit
               where unit.revision_id = plan.current_revision_id and unit.unit_type = 'run') then 'run'
  else 'recovery' end
where plan.current_revision_id is not null
  and not exists (select 1 from public.training_plan_units_v2 unit
                  where unit.revision_id = plan.current_revision_id and unit.unit_type = 'strength')
  and exists (select 1 from public.training_plan_units_v2 unit
              where unit.revision_id = plan.current_revision_id
                and unit.unit_type in ('run', 'mobility', 'stretching'));

update public.training_templates_v2 template
set category = case
  when exists (select 1 from public.training_template_units_v2 unit
               where unit.revision_id = template.current_revision_id and unit.unit_type = 'run') then 'run'
  else 'recovery' end
where template.current_revision_id is not null
  and not exists (select 1 from public.training_template_units_v2 unit
                  where unit.revision_id = template.current_revision_id and unit.unit_type = 'strength')
  and exists (select 1 from public.training_template_units_v2 unit
              where unit.revision_id = template.current_revision_id
                and unit.unit_type in ('run', 'mobility', 'stretching'));

-- Index names keep "one_active"/"one_scheduled": the API maps unique violations by them.
drop index if exists public.training_plans_v2_one_active_per_user_idx;
create unique index training_plans_v2_one_active_per_user_category_idx
  on public.training_plans_v2(user_id, category) where status = 'active';

drop index if exists public.training_plans_v2_one_scheduled_per_user_idx;
create unique index training_plans_v2_one_scheduled_per_user_category_idx
  on public.training_plans_v2(user_id, category) where status = 'scheduled';

-- With one scheduled plan per category a user can have several pending activations; keep
-- at most one per plan.
drop index if exists public.training_plan_activations_v2_one_pending_per_user_idx;
create unique index training_plan_activations_v2_one_pending_per_plan_idx
  on public.training_plan_activations_v2(plan_id) where status = 'pending';

comment on column public.training_plans_v2.category is
  'gym | run | recovery. One active and one scheduled plan per user and category.';
comment on column public.training_templates_v2.category is
  'gym | run | recovery. Copied onto the user plan when a template is saved or activated.';
