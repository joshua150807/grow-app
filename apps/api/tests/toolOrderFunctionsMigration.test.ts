import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  new URL('../../../supabase/migrations/20260809120000_add_tool_reorder_functions.sql', import.meta.url),
  'utf8',
);

describe('tool reorder function migration', () => {
  it('exposes backend-only security-definer RPCs', () => {
    for (const signature of [
      'reorder_open_todos(uuid, uuid[])',
      'reorder_open_goals(uuid, text, uuid[])',
      'reorder_affirmations(uuid, uuid[])',
      'reorder_habit_top_level_open_items(uuid, integer, date, jsonb)',
    ]) {
      expect(migration).toContain(`REVOKE ALL ON FUNCTION public.${signature}`);
      expect(migration).toContain(`GRANT EXECUTE ON FUNCTION public.${signature}`);
    }
    expect(migration.match(/SECURITY DEFINER/g)).toHaveLength(4);
    expect(migration.match(/SET search_path = ''/g)).toHaveLength(4);
  });

  it('validates complete candidate sets before changing positions', () => {
    expect(migration.match(/MESSAGE = 'REORDER_SCOPE_CHANGED'/g)).toHaveLength(4);
    expect(migration).toContain('count(DISTINCT requested_id)');
    expect(migration).toContain('LOCK TABLE public.todos IN SHARE ROW EXCLUSIVE MODE');
    expect(migration).toContain('LOCK TABLE public.goals IN SHARE ROW EXCLUSIVE MODE');
    expect(migration).toContain('LOCK TABLE public.affirmations IN SHARE ROW EXCLUSIVE MODE');
  });

  it('derives habit completion from the exact owner-bound local date', () => {
    expect(migration).toContain('completion.user_id = input_user_id');
    expect(migration).toContain('completion.completed_date = input_local_date');
    expect(migration).toContain('bool_and(completion.habit_id IS NOT NULL) AS is_completed');
    expect(migration).toContain('(extract(isodow FROM input_local_date)::integer - 1) <> input_weekday');
  });

  it('replaces only open slots while preserving completed basis slots', () => {
    expect(migration).toContain('CASE WHEN slot.is_completed THEN slot.item_type ELSE requested.item_type END');
    expect(migration).toContain('CASE WHEN slot.is_completed THEN slot.item_id ELSE requested.item_id END');
    expect(migration).toContain('FROM pg_temp.habit_reorder_candidates WHERE is_completed IS NOT TRUE');
  });
});
