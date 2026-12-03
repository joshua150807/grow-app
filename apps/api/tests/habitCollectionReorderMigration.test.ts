import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(new URL(
  '../../../supabase/migrations/20260811120000_add_habit_collection_reorder.sql',
  import.meta.url,
), 'utf8');

describe('habit collection reorder migration', () => {
  it('is owner-scoped, bounded, exact and atomic', () => {
    expect(migration).toContain('reorder_habit_collection_members');
    expect(migration).toContain('cardinality(input_ordered_habit_ids) > 500');
    expect(migration).toContain('collection.user_id = input_user_id');
    expect(migration).toContain('collection.deleted_at IS NULL');
    expect(migration).toContain('membership.active_until IS NULL');
    expect(migration).toContain("MESSAGE = 'REORDER_SCOPE_CHANGED'");
    expect(migration).toContain('FOR UPDATE');
    expect(migration).not.toMatch(/\bEXECUTE\s+format\s*\(/i);
  });

  it('is service-role-only with an explicit empty search path', () => {
    expect(migration).toContain("SECURITY DEFINER\nSET search_path = ''");
    expect(migration).toContain('FROM PUBLIC, anon, authenticated');
    expect(migration).toContain('TO service_role');
  });
});
