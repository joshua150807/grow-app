import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const migrationUrl = new URL(
  '../../../supabase/migrations/20261202120000_community_conversations.sql',
  import.meta.url,
);

async function migration() {
  return (await readFile(migrationUrl, 'utf8')).toLowerCase();
}

const BACKEND_RPCS = [
  'public.community_get_or_create_direct(uuid, uuid)',
  'public.community_send_message(uuid, uuid, text, text, text, uuid)',
  'public.community_mark_read(uuid, uuid, uuid)',
  'public.community_set_mute(uuid, uuid, timestamptz)',
  'public.community_delete_message(uuid, uuid)',
];

describe('community conversations migration', () => {
  it('is additive and does not touch existing tables', async () => {
    const sql = await migration();
    expect(sql).not.toMatch(/\bdrop\s+(table|column|constraint|policy|index|function)\b/);
    expect(sql).not.toMatch(/\btruncate\b/);
    expect(sql).not.toMatch(/\balter\s+table\s+public\.(profiles|videos|friendships|user_blocks)\b/);
    expect(sql).not.toMatch(/\b(update|delete\s+from|insert\s+into)\s+public\.(profiles|videos)\b/);
  });

  it('pins the production videos.id type before referencing it', async () => {
    const sql = await migration();
    expect(sql.indexOf("video_id_type is distinct from 'uuid'")).toBeGreaterThan(-1);
    expect(sql.indexOf("video_id_type is distinct from 'uuid'")).toBeLessThan(sql.indexOf('create table public.messages'));
    expect(sql).toContain('video_id uuid references public.videos(id) on delete set null');
  });

  it('enforces message shape, length and idempotency keys', async () => {
    const sql = await migration();
    expect(sql).toContain("check (kind in ('text', 'video_share', 'system'))");
    expect(sql).toContain('char_length(body) <= 2000');
    expect(sql).toContain('messages_sender_client_id_key unique (sender_id, client_message_id)');
    expect(sql).toContain('on public.messages (conversation_id, created_at desc, id desc)');
    expect(sql).toContain('on public.conversations (direct_user_low, direct_user_high)\n  where type = \'direct\'');
  });

  it('grants clients only member-scoped SELECT', async () => {
    const sql = await migration();
    for (const table of ['conversations', 'conversation_members', 'messages']) {
      expect(sql).toContain(`alter table public.${table} enable row level security`);
      expect(sql).toContain(`revoke all on table public.${table} from anon, authenticated`);
      expect(sql).toContain(`grant select on table public.${table} to authenticated`);
    }
    expect(sql).not.toMatch(/grant\s+(insert|update|delete|all)[^;]*to authenticated/);
    expect(sql).toContain('using (public.community_is_conversation_member(id))');
    expect(sql).toContain('using (public.community_is_conversation_member(conversation_id))');
    expect(sql).toContain('not public.community_has_blocked(sender_id)');
  });

  it('adds messages to the realtime publication only when it exists', async () => {
    const sql = await migration();
    expect(sql).toContain("if exists (select 1 from pg_publication where pubname = 'supabase_realtime')");
    expect(sql).toContain('alter publication supabase_realtime add table public.messages');
    expect(sql).not.toContain('add table public.conversation_members');
  });

  it('makes every function security definer with an empty search_path', async () => {
    const sql = await migration();
    const blocks = sql.split('create function ').slice(1);
    expect(blocks.length).toBe(BACKEND_RPCS.length + 2);
    for (const block of blocks) {
      const header = block.slice(0, block.indexOf('as $$'));
      expect(header).toContain('security definer');
      expect(header).toContain("set search_path = ''");
    }
  });

  it('lets only service_role execute the backend RPCs', async () => {
    const sql = await migration();
    for (const signature of BACKEND_RPCS) {
      expect(sql).toContain(`revoke all on function ${signature} from public, anon, authenticated`);
      expect(sql).toContain(`grant execute on function ${signature} to service_role`);
    }
    expect(sql).toContain('grant execute on function public.community_is_conversation_member(uuid) to authenticated, service_role');
  });
});
