import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const migrationUrl = new URL('../../../supabase/migrations/20270106120000_add_nutrition_tool.sql', import.meta.url);

const TABLES = [
  'nutrition_goals', 'nutrition_foods', 'nutrition_entries', 'nutrition_day_logs', 'nutrition_favorites',
  'nutrition_saved_days', 'nutrition_recipes', 'nutrition_recipe_bookmarks', 'nutrition_plan_items',
  'nutrition_ai_usage',
];

async function migration() {
  return (await readFile(migrationUrl, 'utf8')).toLowerCase();
}

describe('nutrition tool migration', () => {
  it('is additive', async () => {
    const sql = await migration();
    expect(sql).not.toMatch(/\bdrop\s+(table|column|constraint|policy)\b/);
    expect(sql).not.toMatch(/\btruncate\b/);
    expect(sql).not.toMatch(/\bdelete\s+from\b/);
    expect(sql).not.toMatch(/\balter\s+table\s+public\.(?!nutrition_|%i)/);
  });

  it('creates every table and makes all of them backend-only', async () => {
    const sql = await migration();
    for (const table of TABLES) {
      expect(sql).toContain(`create table public.${table} (`);
      expect(sql).toContain(`'${table}'`);
    }
    expect(sql).toContain("alter table public.%i enable row level security");
    expect(sql).toContain('revoke all on table public.%i from anon, authenticated');
    expect(sql).toContain('grant select, insert, update, delete on table public.%i to service_role');
    expect(sql).not.toContain('create policy');
    expect(sql).not.toMatch(/grant [^;]* to (anon|authenticated)/);
  });

  it('binds user data to auth.users and deletes it with the account', async () => {
    const sql = await migration();
    expect(sql.match(/references auth\.users\(id\) on delete cascade/g)?.length).toBeGreaterThanOrEqual(9);
  });
});
