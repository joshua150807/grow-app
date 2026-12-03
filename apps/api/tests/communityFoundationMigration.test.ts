import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const migrationUrl = new URL(
  '../../../supabase/migrations/20261201120000_community_foundation.sql',
  import.meta.url,
);

async function migration() {
  return (await readFile(migrationUrl, 'utf8')).toLowerCase();
}

function functionBlocks(sql: string) {
  return sql.split('create function ').slice(1).map((block) => {
    const name = block.slice(0, block.indexOf('(')).trim();
    const header = block.slice(0, block.indexOf('as $$'));
    return { name, header };
  });
}

const BACKEND_RPCS = [
  'public.community_accept_terms(uuid, text)',
  'public.community_send_friend_request(uuid, uuid)',
  'public.community_respond_friend_request(uuid, uuid, boolean)',
  'public.community_cancel_friend_request(uuid, uuid)',
  'public.community_remove_friend(uuid, uuid)',
  'public.community_block_user(uuid, uuid)',
  'public.community_unblock_user(uuid, uuid)',
  'public.community_users_blocked(uuid, uuid)',
  'public.community_are_friends(uuid, uuid)',
  'public.community_assert_can_act(uuid)',
];

describe('community foundation migration', () => {
  it('is additive and never rewrites existing profile data', async () => {
    const sql = await migration();
    expect(sql).not.toMatch(/\bdrop\s+(table|column|constraint|policy|index|function)\b/);
    expect(sql).not.toMatch(/\btruncate\b/);
    expect(sql).not.toMatch(/\b(update|delete\s+from|insert\s+into)\s+public\.profiles\b/);
    expect(sql).not.toMatch(/\balter\s+table\s+public\.profiles\b/);
    expect(sql).not.toContain('grow_points');
  });

  it('adds the case-insensitive username prefix index without uniqueness changes', async () => {
    const sql = await migration();
    expect(sql).toContain('create index if not exists profiles_username_lower_prefix_idx');
    expect(sql).toContain('on public.profiles (lower(username) text_pattern_ops)');
    expect(sql).not.toMatch(/create\s+unique\s+index[^;]*profiles/);
  });

  it('enforces canonical pairs, statuses and one row per pair', async () => {
    const sql = await migration();
    expect(sql).toContain('check (user_low < user_high)');
    expect(sql).toContain('check (requester_id in (user_low, user_high))');
    expect(sql).toContain("check (status in ('pending', 'accepted'))");
    expect(sql).toContain('friendships_pair_key unique (user_low, user_high)');
    expect(sql).toContain('check (blocker_id <> blocked_id)');
  });

  it('enables RLS and only grants SELECT on own rows to clients', async () => {
    const sql = await migration();
    for (const table of ['community_consents', 'community_suspensions', 'friendships', 'user_blocks']) {
      expect(sql).toContain(`alter table public.${table} enable row level security`);
      expect(sql).toContain(`revoke all on table public.${table} from anon, authenticated`);
      expect(sql).toContain(`grant all on table public.${table} to service_role`);
    }
    expect(sql).toContain('grant select on table public.friendships to authenticated');
    expect(sql).toContain('grant select on table public.user_blocks to authenticated');
    expect(sql).toContain('grant select on table public.community_consents to authenticated');
    expect(sql).not.toMatch(/grant\s+[a-z, ]*on table public\.community_suspensions to authenticated/);
    expect(sql).not.toMatch(/grant\s+(insert|update|delete|all)[^;]*to authenticated/);
    expect(sql).toContain('using ((select auth.uid()) in (user_low, user_high))');
    expect(sql).toContain('using ((select auth.uid()) = blocker_id)');
  });

  it('makes every function security definer with an empty search_path', async () => {
    const sql = await migration();
    const blocks = functionBlocks(sql);
    expect(blocks.length).toBe(BACKEND_RPCS.length + 1);
    for (const block of blocks) {
      expect(block.header, block.name).toContain('security definer');
      expect(block.header, block.name).toContain("set search_path = ''");
    }
  });

  it('lets only service_role execute the backend RPCs', async () => {
    const sql = await migration();
    for (const signature of BACKEND_RPCS) {
      expect(sql).toContain(`revoke all on function ${signature} from public, anon, authenticated`);
      expect(sql).toContain(`grant execute on function ${signature} to service_role`);
      expect(sql).not.toContain(`grant execute on function ${signature} to authenticated`);
    }
    expect(sql).toContain('grant execute on function public.community_has_blocked(uuid) to authenticated, service_role');
  });

  it('uses the custom SQLSTATEs the API maps', async () => {
    const sql = await migration();
    for (const code of ['grtos', 'grsus', 'grrlm']) {
      expect(sql).toContain(`errcode = '${code}'`);
    }
  });
});
