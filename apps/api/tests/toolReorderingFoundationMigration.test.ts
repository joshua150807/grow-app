import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const migrationUrl = new URL(
  '../../../supabase/migrations/20260807120000_add_tool_reordering_foundation.sql',
  import.meta.url,
);

async function migration() {
  return (await readFile(migrationUrl, 'utf8')).replace(/\r\n/g, '\n').toLowerCase();
}

describe('tool reordering foundation migration', () => {
  it('is additive and preserves legacy columns, indexes, triggers, and nullability', async () => {
    const sql = await migration();
    expect(sql).not.toMatch(/\bdrop\s+(table|column|constraint|index|policy|trigger)\b/);
    expect(sql).not.toMatch(/\brename\s+(column|table)\b/);
    expect(sql).not.toMatch(/\balter\s+column\s+(user_id|completed|created_at)\s+set\s+not\s+null\b/);
    expect(sql).not.toContain('affirmations_user_created_idx');
    expect(sql).not.toContain('record_todo_first_completion');
    expect(sql).not.toMatch(/\b(create|replace)\s+(function|trigger)\b/);
  });

  it('adds nullable non-negative sort positions to all three legacy tables', async () => {
    const sql = await migration();
    for (const table of ['todos', 'goals', 'affirmations']) {
      expect(sql).toContain(`alter table public.${table}\n  add column sort_position integer;`);
      expect(sql).toContain(`${table}_sort_position_check`);
      expect(sql).toContain('check (sort_position is null or sort_position >= 0)');
      expect(sql).not.toContain(`alter table public.${table}\n  add column sort_position integer not null`);
    }
  });

  it('uses null-safe open predicates and leaves completed todos and goals unpositioned', async () => {
    const sql = await migration();
    expect(sql.match(/where completed is not true/g)).toHaveLength(4);
    expect(sql.match(/set sort_position = null\nwhere completed is true/g)).toHaveLength(2);
    expect(sql).not.toMatch(/where\s+(not\s+completed|completed\s*=\s*false)/);
  });

  it('backfills todos in the exact legacy visible order with a UUID tiebreaker', async () => {
    const sql = await migration();
    expect(sql).toMatch(/partition by user_id\s+order by\s+\(due_at is null\) asc,\s+due_at asc,\s+created_at desc,\s+id asc/);
  });

  it('backfills goals per owner and category in creation order', async () => {
    const sql = await migration();
    expect(sql).toMatch(/partition by user_id, category\s+order by created_at asc, id asc/);
  });

  it('backfills affirmations newest-first and retains the legacy read index', async () => {
    const sql = await migration();
    expect(sql).toMatch(/partition by user_id\s+order by created_at desc, id asc/);
    expect(sql).not.toMatch(/drop\s+index[^;]*affirmations_user_created_idx/);
  });

  it('creates the required read and scoped unique indexes', async () => {
    const sql = await migration();
    for (const index of [
      'todos_user_completed_sort_position_idx',
      'todos_user_open_sort_position_unique_idx',
      'goals_user_category_completed_sort_position_idx',
      'goals_user_category_open_sort_position_unique_idx',
      'affirmations_user_sort_position_idx',
      'affirmations_user_sort_position_unique_idx',
    ]) expect(sql).toContain(index);
    expect(sql).toContain('on public.todos (user_id, sort_position)');
    expect(sql).toContain('on public.goals (user_id, category, sort_position)');
    expect(sql).toContain('on public.affirmations (user_id, sort_position)');
  });

  it('creates an owner- and weekday-scoped relational habit order table', async () => {
    const sql = await migration();
    expect(sql).toContain('create table public.habit_top_level_order');
    expect(sql).toContain('check (weekday between 0 and 6)');
    expect(sql).toContain('check (position >= 0)');
    expect(sql).toContain('check ((habit_id is not null) <> (collection_id is not null))');
    expect(sql).toContain('unique (user_id, weekday, position)');
    expect(sql).toContain('habit_top_level_order_habit_day_unique_idx');
    expect(sql).toContain('habit_top_level_order_collection_day_unique_idx');
  });

  it('uses owner-bound cascading foreign keys for both habit item types', async () => {
    const sql = await migration();
    expect(sql).toMatch(/foreign key \(habit_id, user_id\)\s+references public\.habits\(id, user_id\)\s+on delete cascade/);
    expect(sql).toMatch(/foreign key \(collection_id, user_id\)\s+references public\.habit_collections\(id, user_id\)\s+on delete cascade/);
  });

  it('backfills visible collections before free habits in stable legacy order', async () => {
    const sql = await migration();
    expect(sql).toContain('cross join lateral unnest(collection.days)');
    expect(sql).toContain('collection.deleted_at is null');
    expect(sql).toContain('membership.active_until is null');
    expect(sql).toContain('cross join lateral unnest(habit.days)');
    expect(sql).toMatch(/order by item_kind asc, item_created_at asc, item_id asc/);
    expect(sql).not.toMatch(/delete\s+from\s+public\.habit_collection_memberships/);
    expect(sql).not.toMatch(/update\s+public\.habit_collection_memberships/);
  });

  it('treats only an active membership in a visible collection for that weekday as non-free', async () => {
    const sql = await migration();
    const freeHabitQuery = sql.slice(
      sql.indexOf('from public.habits as habit'),
      sql.indexOf('), ranked_top_level_items as ('),
    );

    expect(freeHabitQuery).toMatch(
      /where not exists \(\s+select 1\s+from public\.habit_collection_memberships as membership\s+join public\.habit_collections as collection\s+on collection\.id = membership\.collection_id\s+and collection\.user_id = membership\.user_id\s+where membership\.habit_id = habit\.id\s+and membership\.user_id = habit\.user_id\s+and membership\.active_until is null\s+and collection\.deleted_at is null\s+and scheduled_day\.weekday = any\(collection\.days\)\s+\)/,
    );
    expect(freeHabitQuery).not.toMatch(
      /where not exists \(\s+select 1\s+from public\.habit_collection_memberships as membership\s+where/,
    );
  });

  it('allows owner reads while keeping direct client mutations unavailable', async () => {
    const sql = await migration();
    expect(sql).toContain('alter table public.habit_top_level_order enable row level security');
    expect(sql).toContain('revoke all on table public.habit_top_level_order from anon, authenticated');
    expect(sql).toContain('grant select on table public.habit_top_level_order to authenticated');
    expect(sql).toContain('grant all on table public.habit_top_level_order to service_role');
    expect(sql).toContain('for select\n  to authenticated\n  using (auth.uid() = user_id)');
    expect(sql).not.toMatch(/create policy[\s\S]{0,200}for (insert|update|delete)/);
  });
});
