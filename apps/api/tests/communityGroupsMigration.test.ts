import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const migrationUrl = new URL('../../../supabase/migrations/20261203120000_community_groups.sql', import.meta.url);

async function migration() {
  return (await readFile(migrationUrl, 'utf8')).toLowerCase();
}

const BACKEND_RPCS = [
  'public.community_create_group(uuid, text, uuid[])',
  'public.community_rename_group(uuid, uuid, text)',
  'public.community_add_group_members(uuid, uuid, uuid[])',
  'public.community_remove_group_member(uuid, uuid, uuid)',
  'public.community_leave_conversation(uuid, uuid)',
  'public.community_add_system_message(uuid, text, uuid, uuid[], jsonb)',
  'public.community_assert_can_invite(uuid, uuid[])',
  'public.community_lock_group(uuid, uuid)',
];

describe('community groups migration', () => {
  it('is additive: no new tables, drops or data rewrites', async () => {
    const sql = await migration();
    expect(sql).not.toMatch(/\bcreate\s+table\b/);
    expect(sql).not.toMatch(/\bdrop\s+(table|column|constraint|policy|index|function)\b/);
    expect(sql).not.toMatch(/\btruncate\b/);
    expect(sql).not.toMatch(/\balter\s+table\b/);
    expect(sql).not.toMatch(/\bgrant\s+[^;]*to authenticated/);
  });

  it('encodes the group rules', async () => {
    const sql = await migration();
    expect(sql).toContain('active_count + cardinality(invitees) > 20');
    expect(sql).toContain('cardinality(invitees) > 19');
    expect(sql).toContain('for update');
    expect(sql).toContain("errcode = 'grfor'");
    expect(sql).toContain("errcode = 'grlim'");
    expect(sql).toContain('public.community_are_friends(inviter_id, invitee)');
    expect(sql).toContain('public.community_users_blocked(inviter_id, invitee)');
  });

  it('keeps an owner after account deletion', async () => {
    const sql = await migration();
    expect(sql).toContain('after delete on public.conversation_members');
    expect(sql).toContain('community_promote_owner_after_member_delete');
  });

  it('makes every function security definer with an empty search_path', async () => {
    const sql = await migration();
    const blocks = sql.split('create function ').slice(1);
    expect(blocks.length).toBe(BACKEND_RPCS.length + 1);
    for (const block of blocks) {
      const header = block.slice(0, block.indexOf('as $$'));
      expect(header).toContain('security definer');
      expect(header).toContain("set search_path = ''");
    }
  });

  it('lets only service_role execute the RPCs', async () => {
    const sql = await migration();
    for (const signature of BACKEND_RPCS) {
      expect(sql).toContain(`revoke all on function ${signature} from public, anon, authenticated`);
      expect(sql).toContain(`grant execute on function ${signature} to service_role`);
    }
  });
});
