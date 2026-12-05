import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const migrationUrl = new URL(
  '../../../supabase/migrations/20261129120000_add_recommendation_ratings.sql',
  import.meta.url,
);

async function migration() {
  return (await readFile(migrationUrl, 'utf8')).toLowerCase();
}

describe('recommendation ratings migration', () => {
  it('is additive and does not touch existing tables', async () => {
    const sql = await migration();
    expect(sql).not.toMatch(/\bdrop\s+(table|column|constraint|policy|function)\b/);
    expect(sql).not.toMatch(/\balter\s+table\s+public\.(?!recommendation_ratings\b)/);
    expect(sql).not.toMatch(/\btruncate\b/);
    expect(sql).not.toMatch(/\bdelete\s+from\b/);
  });

  it('creates an owner-bound table with one rating per user and recommendation', async () => {
    const sql = await migration();
    expect(sql).toContain('create table public.recommendation_ratings');
    expect(sql).toContain('references auth.users(id) on delete cascade');
    expect(sql).toContain('primary key (user_id, recommendation_id)');
    expect(sql).toContain('rating between 1 and 5');
    expect(sql).toContain("recommendation_id ~ '^[a-z0-9-]{1,64}$'");
    expect(sql).toContain('recommendation_ratings_recommendation_idx');
  });

  it('enables RLS without client policies and revokes direct client access', async () => {
    const sql = await migration();
    expect(sql).toContain('alter table public.recommendation_ratings enable row level security');
    expect(sql).not.toContain('create policy');
    expect(sql).toContain('revoke all on table public.recommendation_ratings from anon, authenticated');
    expect(sql).not.toMatch(/grant[^;]*to[^;]*\b(anon|authenticated)\b/);
  });

  it('limits the summary function to service_role', async () => {
    const sql = await migration();
    expect(sql).toContain('create function public.get_recommendation_rating_summary(p_user_id uuid)');
    expect(sql).toContain('security invoker');
    expect(sql).toContain('set search_path = public');
    expect(sql).toContain(
      'revoke all on function public.get_recommendation_rating_summary(uuid) from public, anon, authenticated',
    );
    expect(sql).toContain('grant execute on function public.get_recommendation_rating_summary(uuid) to service_role');
  });
});

describe('recommendation ratings API visibility migration', () => {
  const visibilityUrl = new URL(
    '../../../supabase/migrations/20261130090000_recommendation_ratings_api_visibility.sql',
    import.meta.url,
  );

  async function visibilityMigration() {
    return (await readFile(visibilityUrl, 'utf8')).toLowerCase();
  }

  it('grants only SELECT to API roles and adds no policy', async () => {
    const sql = await visibilityMigration();
    expect(sql).toContain('grant select on table public.recommendation_ratings to anon, authenticated');
    expect(sql).not.toMatch(/grant[^;]*(insert|update|delete|truncate|all)[^;]*to[^;]*(anon|authenticated)/);
    expect(sql).not.toContain('create policy');
    expect(sql).not.toContain('disable row level security');
  });

  it('drops the unused summary function instead of exposing it and reloads the schema cache', async () => {
    const sql = await visibilityMigration();
    expect(sql).toContain('drop function if exists public.get_recommendation_rating_summary(uuid)');
    expect(sql).not.toMatch(/grant execute[^;]*get_recommendation_rating_summary/);
    expect(sql).toContain("notify pgrst, 'reload schema'");
  });

  it('touches no other table', async () => {
    const sql = await visibilityMigration();
    expect(sql).not.toMatch(/\b(table|on)\s+public\.(?!recommendation_ratings\b)/);
  });
});
