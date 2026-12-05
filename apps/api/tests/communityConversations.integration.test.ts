import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createPool,
  createUser,
  inRole,
  resetCommunityData,
  setupCommunityDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const userC = '33333333-3333-4333-8333-333333333333';

async function expectSqlState(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ code });
}

describe('community conversations PostgreSQL integration', () => {
  let pool: Pool;

  beforeAll(async () => {
    pool = createPool();
    await setupCommunityDatabase(pool);
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    await createUser(pool, userA, 'alpha');
    await createUser(pool, userB, 'bravo');
    await createUser(pool, userC, 'charlie');
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await teardownCommunityDatabase(pool);
    } finally {
      await pool.end();
    }
  });

  async function befriend(first: string, second: string) {
    await pool.query('select public.community_send_friend_request($1, $2)', [first, second]);
    await pool.query('select public.community_send_friend_request($1, $2)', [second, first]);
  }

  async function direct(first: string, second: string) {
    const result = await pool.query('select public.community_get_or_create_direct($1, $2) as id', [first, second]);
    return String(result.rows[0].id);
  }

  async function send(sender: string, conversationId: string, body: string, clientId = `client-${Math.random().toString(36).slice(2, 12)}`) {
    const result = await pool.query(
      `select public.community_send_message($1, $2, $3, 'text', $4, null) as result`,
      [sender, conversationId, clientId, body],
    );
    return result.rows[0].result as { message_id: string; inserted: boolean };
  }

  it('creates exactly one direct conversation per friend pair with two members', async () => {
    await befriend(userA, userB);
    const first = await direct(userA, userB);
    const second = await direct(userB, userA);
    expect(second).toBe(first);

    const members = await pool.query('select user_id, role from public.conversation_members where conversation_id = $1 order by user_id', [first]);
    expect(members.rows).toEqual([{ user_id: userA, role: 'member' }, { user_id: userB, role: 'member' }]);
  });

  it('refuses direct conversations with non-friends, blocked users, self and without consent', async () => {
    await expectSqlState(direct(userA, userB), 'GRNFR');
    await expectSqlState(direct(userA, userA), '22023');
    await befriend(userA, userC);
    await pool.query('select public.community_block_user($1, $2)', [userC, userA]);
    await expectSqlState(direct(userA, userC), 'GRBLK');
    await pool.query('delete from public.community_consents where user_id = $1', [userA]);
    await expectSqlState(direct(userA, userB), 'GRTOS');
  });

  it('stores messages idempotently by client id and updates last message and sender read state', async () => {
    await befriend(userA, userB);
    const conversationId = await direct(userA, userB);
    const first = await send(userA, conversationId, '  Hallo  ', 'client-0001');
    const replay = await send(userA, conversationId, 'other text', 'client-0001');

    expect(first.inserted).toBe(true);
    expect(replay).toEqual({ message_id: first.message_id, inserted: false });

    const rows = await pool.query('select body from public.messages where conversation_id = $1', [conversationId]);
    expect(rows.rows).toEqual([{ body: 'Hallo' }]);

    const conversation = await pool.query('select last_message_id from public.conversations where id = $1', [conversationId]);
    expect(conversation.rows[0].last_message_id).toBe(first.message_id);
    const member = await pool.query('select last_read_message_id from public.conversation_members where conversation_id = $1 and user_id = $2', [conversationId, userA]);
    expect(member.rows[0].last_read_message_id).toBe(first.message_id);
  });

  it('rejects reusing a client id in another conversation', async () => {
    await befriend(userA, userB);
    await befriend(userA, userC);
    const ab = await direct(userA, userB);
    const ac = await direct(userA, userC);
    await send(userA, ab, 'one', 'client-shared');
    await expectSqlState(send(userA, ac, 'two', 'client-shared'), '23505');
  });

  it('blocks sending after a block and after unfriending, but keeps history readable', async () => {
    await befriend(userA, userB);
    const conversationId = await direct(userA, userB);
    await send(userB, conversationId, 'before');

    await pool.query('select public.community_remove_friend($1, $2)', [userA, userB]);
    await expectSqlState(send(userA, conversationId, 'after unfriend'), 'GRNFR');

    await befriend(userA, userB);
    await pool.query('select public.community_block_user($1, $2)', [userB, userA]);
    await expectSqlState(send(userA, conversationId, 'after block'), 'GRBLK');

    const history = await inRole(pool, 'authenticated', userA, (client) => client.query('select body from public.messages'));
    expect(history.rows).toEqual([{ body: 'before' }]);
  });

  it('validates kinds, bodies and video shares', async () => {
    await befriend(userA, userB);
    const conversationId = await direct(userA, userB);
    const call = (kind: string, body: string | null, videoId: string | null, clientId: string) => pool.query(
      'select public.community_send_message($1, $2, $3, $4, $5, $6)',
      [userA, conversationId, clientId, kind, body, videoId],
    );

    await expectSqlState(call('system', 'x', null, 'client-sys1'), '22023');
    await expectSqlState(call('text', '   ', null, 'client-empty'), '22023');
    await expectSqlState(call('text', 'x'.repeat(2001), null, 'client-long'), '22023');
    await expectSqlState(call('text', 'x', null, 'short'), '22023');

    const inactive = await pool.query(`insert into public.videos (title, is_active) values ('old', false) returning id`);
    await expectSqlState(call('video_share', null, inactive.rows[0].id, 'client-vid1'), 'GRVID');
    const active = await pool.query(`insert into public.videos (title, is_active) values ('new', true) returning id`);
    await expect(call('video_share', null, active.rows[0].id, 'client-vid2')).resolves.toBeTruthy();

    await pool.query('delete from public.videos where id = $1', [active.rows[0].id]);
    const kept = await pool.query(`select kind, video_id from public.messages where client_message_id = 'client-vid2'`);
    expect(kept.rows).toEqual([{ kind: 'video_share', video_id: null }]);
  });

  it('caps a sender at 60 messages per minute', async () => {
    await befriend(userA, userB);
    const conversationId = await direct(userA, userB);
    await pool.query(`
      insert into public.messages (conversation_id, sender_id, kind, body, client_message_id)
      select $1, $2, 'text', 'spam', 'bulk-' || lpad(g::text, 6, '0') from generate_series(1, 60) g
    `, [conversationId, userA]);
    await expectSqlState(send(userA, conversationId, 'one more'), 'GRRLM');
    await pool.query(`update public.messages set created_at = now() - interval '2 minutes' where sender_id = $1`, [userA]);
    await expect(send(userA, conversationId, 'later')).resolves.toMatchObject({ inserted: true });
  });

  it('only moves read state forward and only for members', async () => {
    await befriend(userA, userB);
    const conversationId = await direct(userA, userB);
    const first = await send(userA, conversationId, 'one');
    const second = await send(userA, conversationId, 'two');

    await pool.query('select public.community_mark_read($1, $2, $3)', [userB, conversationId, second.message_id]);
    await pool.query('select public.community_mark_read($1, $2, $3)', [userB, conversationId, first.message_id]);
    const member = await pool.query('select last_read_message_id from public.conversation_members where conversation_id = $1 and user_id = $2', [conversationId, userB]);
    expect(member.rows[0].last_read_message_id).toBe(second.message_id);

    await expectSqlState(pool.query('select public.community_mark_read($1, $2, $3)', [userC, conversationId, second.message_id]), 'P0002');
  });

  it('lets only the sender soft-delete a message', async () => {
    await befriend(userA, userB);
    const conversationId = await direct(userA, userB);
    const message = await send(userA, conversationId, 'secret');

    await expectSqlState(pool.query('select public.community_delete_message($1, $2)', [userB, message.message_id]), 'P0002');
    const deleted = await pool.query('select public.community_delete_message($1, $2) as conversation_id', [userA, message.message_id]);
    expect(deleted.rows[0].conversation_id).toBe(conversationId);
    const row = await pool.query('select body, deleted_at is not null as deleted from public.messages where id = $1', [message.message_id]);
    expect(row.rows[0]).toEqual({ body: null, deleted: true });
    await expectSqlState(pool.query('select public.community_delete_message($1, $2)', [userA, message.message_id]), 'P0002');
  });

  it('mutes only for active members', async () => {
    await befriend(userA, userB);
    const conversationId = await direct(userA, userB);
    await pool.query(`select public.community_set_mute($1, $2, 'infinity')`, [userA, conversationId]);
    const row = await pool.query('select muted_until::text from public.conversation_members where conversation_id = $1 and user_id = $2', [conversationId, userA]);
    expect(row.rows[0].muted_until).toBe('infinity');
    await expectSqlState(pool.query('select public.community_set_mute($1, $2, null)', [userC, conversationId]), 'P0002');
  });

  it('publishes messages to supabase_realtime', async () => {
    const result = await pool.query(`select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'`);
    expect(result.rowCount).toBe(1);
  });

  describe('row level security', () => {
    let conversationId: string;

    beforeEach(async () => {
      await befriend(userA, userB);
      conversationId = await direct(userA, userB);
      await send(userA, conversationId, 'hi bravo');
      await send(userB, conversationId, 'hi alpha');
    });

    it('hides conversations, members and messages from non-members', async () => {
      for (const table of ['conversations', 'conversation_members', 'messages']) {
        const asC = await inRole(pool, 'authenticated', userC, (client) => client.query(`select * from public.${table}`));
        expect(asC.rows, table).toHaveLength(0);
        const asA = await inRole(pool, 'authenticated', userA, (client) => client.query(`select * from public.${table}`));
        expect(asA.rows.length, table).toBeGreaterThan(0);
      }
    });

    it('hides everything from members who left', async () => {
      await pool.query('update public.conversation_members set left_at = now() where user_id = $1', [userB]);
      const asB = await inRole(pool, 'authenticated', userB, (client) => client.query('select * from public.messages'));
      expect(asB.rows).toHaveLength(0);
    });

    it('hides messages from senders I blocked', async () => {
      await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [userA, userB]);
      const asA = await inRole(pool, 'authenticated', userA, (client) => client.query('select body from public.messages'));
      expect(asA.rows).toEqual([{ body: 'hi bravo' }]);
      const asB = await inRole(pool, 'authenticated', userB, (client) => client.query('select body from public.messages order by created_at'));
      expect(asB.rows).toHaveLength(2);
    });

    it.each([
      [`insert into public.messages (conversation_id, sender_id, kind, body) values ($1, $2, 'text', 'x')`],
      [`update public.messages set body = 'hacked' where conversation_id = $1 and sender_id = $2`],
      [`delete from public.messages where conversation_id = $1 and sender_id = $2`],
      [`insert into public.conversation_members (conversation_id, user_id) values ($1, $2)`],
      [`update public.conversations set title = 'x' where id = $1 and created_by = $2`],
    ])('denies direct client writes: %s', async (sql) => {
      await expectSqlState(inRole(pool, 'authenticated', userA, (client) => client.query(sql, [conversationId, userA])), '42501');
    });

    it.each([
      ['select public.community_send_message($1, $2, \'client-x123\', \'text\', \'x\', null)', (id: string) => [userA, id]],
      ['select public.community_get_or_create_direct($1, $2)', () => [userA, userB]],
      ['select public.community_mark_read($1, $2, $2)', (id: string) => [userA, id]],
      ['select public.community_delete_message($1, $2)', (id: string) => [userA, id]],
    ])('denies client execution of backend RPCs: %s', async (sql, params) => {
      await expectSqlState(inRole(pool, 'authenticated', userA, (client) => client.query(sql, params(conversationId))), '42501');
    });
  });
});
