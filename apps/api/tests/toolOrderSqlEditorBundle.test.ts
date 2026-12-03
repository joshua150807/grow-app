import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const migrations = [
  '20261206120000_add_tool_reordering_foundation',
  '20261206130000_add_tool_reorder_functions',
  '20261206140000_reset_sort_position_on_state_change',
  '20261206150000_add_habit_collection_reorder',
];

const read = (path: string) => readFile(new URL(`../../../${path}`, import.meta.url), 'utf8')
  .then((text) => text.replace(/\r\n/g, '\n'));

describe('tool order SQL editor bundle', () => {
  it('contains every reorder migration verbatim, in order, inside one transaction', async () => {
    const bundle = await read('docs/tool-order/sql-editor-apply.sql');
    let cursor = bundle.indexOf('BEGIN;\n');
    expect(cursor).toBeGreaterThan(-1);
    for (const name of migrations) {
      const sql = await read(`supabase/migrations/${name}.sql`);
      const start = bundle.indexOf(`-- ===== BEGIN ${name}.sql =====\n`, cursor);
      expect(start, `${name} missing or out of order`).toBeGreaterThan(cursor);
      const body = start + `-- ===== BEGIN ${name}.sql =====\n`.length;
      const end = bundle.indexOf(`-- ===== END ${name}.sql =====`, body);
      expect(bundle.slice(body, end), `${name} differs from the migration file`).toBe(sql);
      cursor = end;
    }
    expect(bundle.indexOf('COMMIT;', cursor)).toBeGreaterThan(cursor);
    expect(bundle.match(/^BEGIN;$/gm)).toHaveLength(1);
    expect(bundle.match(/^COMMIT;$/gm)).toHaveLength(1);
  });
});
