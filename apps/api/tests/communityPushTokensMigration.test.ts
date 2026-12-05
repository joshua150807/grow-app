import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const migrationUrl = new URL('../../../supabase/migrations/20261205120000_community_push_tokens.sql', import.meta.url);

describe('community push tokens migration', () => {
  it('is additive and server-only', async () => {
    const sql = (await readFile(migrationUrl, 'utf8')).toLowerCase();
    expect(sql).not.toMatch(/\bdrop\s+(table|column|constraint|policy|index|function)\b/);
    expect(sql).not.toMatch(/\btruncate\b/);
    expect(sql).toContain('alter table public.push_tokens enable row level security');
    expect(sql).toContain('revoke all on table public.push_tokens from anon, authenticated');
    expect(sql).not.toMatch(/grant\s+[^;]*to authenticated/);
    expect(sql).toContain('constraint push_tokens_token_key unique (token)');
    expect(sql).toContain('references auth.users(id) on delete cascade');
  });

  it('only lets service_role execute the token RPCs', async () => {
    const sql = (await readFile(migrationUrl, 'utf8')).toLowerCase();
    const blocks = sql.split('create function ').slice(1);
    expect(blocks).toHaveLength(3);
    for (const block of blocks) {
      const header = block.slice(0, block.indexOf('as $$'));
      expect(header).toContain('security definer');
      expect(header).toContain("set search_path = ''");
    }
    for (const signature of [
      'public.community_upsert_push_token(uuid, text, text, text)',
      'public.community_delete_push_token(uuid, text)',
      'public.community_delete_push_tokens_by_value(text[])',
    ]) {
      expect(sql).toContain(`revoke all on function ${signature} from public, anon, authenticated`);
      expect(sql).toContain(`grant execute on function ${signature} to service_role`);
    }
  });
});
