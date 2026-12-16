import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const migrations = {
  community_scheduled_messages: '20261217130000_community_scheduled_messages.sql',
  community_group_profiles: '20261217140000_community_group_profiles.sql',
};

describe('backend-only community tables (scheduled messages, group profiles)', () => {
  for (const [table, file] of Object.entries(migrations)) {
    it(`${table} is additive with RLS on and no client access`, async () => {
      const sql = (await readFile(new URL(`../../../supabase/migrations/${file}`, import.meta.url), 'utf8')).toLowerCase();
      expect(sql).not.toMatch(/\bdrop\s+(table|column|constraint|policy|index|function)\b/);
      expect(sql).not.toMatch(/\btruncate\b/);
      expect(sql).toContain(`create table public.${table}`);
      expect(sql).toContain(`alter table public.${table} enable row level security`);
      expect(sql).toContain(`revoke all on table public.${table} from anon, authenticated`);
      expect(sql).not.toMatch(/create policy/);
      expect(sql).not.toMatch(/grant\s+[^;]*to\s+(anon|authenticated)/);
      expect(sql).toContain('references public.conversations(id) on delete cascade');
    });
  }

  it('limits scheduled message bodies and statuses, and keeps client ids unique per sender', async () => {
    const sql = (await readFile(new URL(`../../../supabase/migrations/${migrations.community_scheduled_messages}`, import.meta.url), 'utf8')).toLowerCase();
    expect(sql).toContain('char_length(btrim(body)) between 1 and 2000');
    expect(sql).toContain("status in ('pending', 'sending', 'sent', 'failed', 'cancelled')");
    expect(sql).toContain('unique (sender_id, client_message_id)');
  });

  it('keeps group pictures inside the groups/ folder and descriptions short', async () => {
    const sql = (await readFile(new URL(`../../../supabase/migrations/${migrations.community_group_profiles}`, import.meta.url), 'utf8')).toLowerCase();
    expect(sql).toContain("avatar_path like 'groups/%'");
    expect(sql).toContain('char_length(description) between 1 and 300');
  });
});
