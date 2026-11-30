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

const owner = '11111111-1111-4111-8111-111111111111';
const bravo = '22222222-2222-4222-8222-222222222222';
const charlie = '33333333-3333-4333-8333-333333333333';
const stranger = '44444444-4444-4444-8444-444444444444';

function filler(index: number) {
  return `bbbbbbbb-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

async function expectSqlState(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ code });
}

describe('community groups PostgreSQL integration', () => {
  let pool: Pool;

  beforeAll(async () => {
    pool = createPool();
    await setupCommunityDatabase(pool);
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    await createUser(pool, owner, 'owner');
    await createUser(pool, bravo, 'bravo');
    await createUser(pool, charlie, 'charlie');
    await createUser(pool, stranger, 'stranger');
    await befriend(owner, bravo);
    await befriend(owner, charlie);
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

  async function createGroup(creator: string, members: string[], title = 'Gym Crew') {
    const result = await pool.query('select public.community_create_group($1, $2, $3::uuid[]) as id', [creator, title, members]);
    return String(result.rows[0].id);
  }

  async function members(conversationId: string) {
    const result = await pool.query(
      `select user_id, role from public.conversation_members
       where conversation_id = $1 and left_at is null order by joined_at, user_id`,
      [conversationId],
    );
    return result.rows as Array<{ user_id: string; role: string }>;
  }

  async function systemEvents(conversationId: string) {
    const result = await pool.query(
      `select system_event from public.messages where conversation_id = $1 and kind = 'system' order by created_at, id`,
      [conversationId],
    );
    return result.rows.map((row) => row.system_event as Record<string, unknown>);
  }

  async function addFillers(count: number) {
    const ids: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const id = filler(index);
      ids.push(id);
      await createUser(pool, id, `filler_${index}`);
      await befriend(owner, id);
    }
    return ids;
  }

  it('creates a group with the creator as owner and a group_created system message', async () => {
    const groupId = await createGroup(owner, [bravo, charlie, bravo, owner], '  Gym Crew  ');
    const conversation = await pool.query('select type, title, created_by, last_message_id from public.conversations where id = $1', [groupId]);
    expect(conversation.rows[0]).toMatchObject({ type: 'group', title: 'Gym Crew', created_by: owner });
    expect(conversation.rows[0].last_message_id).toBeTruthy();

    expect(await members(groupId)).toEqual(expect.arrayContaining([
      { user_id: owner, role: 'owner' },
      { user_id: bravo, role: 'member' },
      { user_id: charlie, role: 'member' },
    ]));
    const [event] = await systemEvents(groupId);
    expect(event).toMatchObject({ type: 'group_created', actor_id: owner, actor_username: 'owner', title: 'Gym Crew' });
    expect(event!.target_usernames).toEqual(['bravo', 'charlie']);
  });

  it('only lets friends be invited and respects blocks', async () => {
    await expectSqlState(createGroup(owner, [stranger]), 'GRNFR');
    await pool.query('select public.community_block_user($1, $2)', [charlie, owner]);
    await expectSqlState(createGroup(owner, [charlie]), 'GRBLK');
    await expectSqlState(createGroup(owner, ['55555555-5555-4555-8555-555555555555']), 'P0002');
  });

  it('validates titles, member counts, consent and the daily creation cap', async () => {
    await expectSqlState(createGroup(owner, [bravo], '   '), '22023');
    await expectSqlState(createGroup(owner, [bravo], 'x'.repeat(51)), '22023');
    await expectSqlState(createGroup(owner, [owner]), '22023');
    await expectSqlState(createGroup(owner, Array.from({ length: 20 }, (_, index) => filler(index))), 'GRLIM');

    for (let index = 0; index < 10; index += 1) await createGroup(owner, [bravo], `Group ${index}`);
    await expectSqlState(createGroup(owner, [bravo], 'Eleven'), 'GRRLM');

    await pool.query('delete from public.community_consents where user_id = $1', [owner]);
    await expectSqlState(createGroup(owner, [bravo]), 'GRTOS');
  });

  it('lets only the owner rename, add and remove', async () => {
    const groupId = await createGroup(owner, [bravo]);
    await expectSqlState(pool.query('select public.community_rename_group($1, $2, $3)', [bravo, groupId, 'Hijack']), 'GRFOR');
    await expectSqlState(pool.query('select public.community_add_group_members($1, $2, $3::uuid[])', [bravo, groupId, [charlie]]), 'GRFOR');
    await expectSqlState(pool.query('select public.community_remove_group_member($1, $2, $3)', [bravo, groupId, owner]), 'GRFOR');
    await expectSqlState(pool.query('select public.community_rename_group($1, $2, $3)', [stranger, groupId, 'x']), 'P0002');

    await pool.query('select public.community_rename_group($1, $2, $3)', [owner, groupId, 'Morning Crew']);
    await pool.query('select public.community_rename_group($1, $2, $3)', [owner, groupId, 'Morning Crew']);
    const added = await pool.query('select public.community_add_group_members($1, $2, $3::uuid[]) as count', [owner, groupId, [charlie, bravo]]);
    expect(added.rows[0].count).toBe(1);
    await pool.query('select public.community_remove_group_member($1, $2, $3)', [owner, groupId, bravo]);
    await expectSqlState(pool.query('select public.community_remove_group_member($1, $2, $3)', [owner, groupId, owner]), '22023');
    await expectSqlState(pool.query('select public.community_remove_group_member($1, $2, $3)', [owner, groupId, bravo]), '22023');

    expect((await systemEvents(groupId)).map((event) => event.type)).toEqual([
      'group_created', 'renamed', 'member_added', 'member_removed',
    ]);
    expect((await members(groupId)).map((member) => member.user_id).sort()).toEqual([owner, charlie].sort());
  });

  it('only allows adding friends of the owner', async () => {
    const groupId = await createGroup(owner, [bravo]);
    await expectSqlState(pool.query('select public.community_add_group_members($1, $2, $3::uuid[])', [owner, groupId, [stranger]]), 'GRNFR');
  });

  it('enforces the 20 member limit', async () => {
    const fillers = await addFillers(19);
    const groupId = await createGroup(owner, fillers);
    expect(await members(groupId)).toHaveLength(20);
    await expectSqlState(pool.query('select public.community_add_group_members($1, $2, $3::uuid[])', [owner, groupId, [bravo]]), 'GRLIM');
  });

  it('serializes concurrent additions so the limit cannot be exceeded', async () => {
    const fillers = await addFillers(18);
    const groupId = await createGroup(owner, fillers.slice(0, 9));
    const first = fillers.slice(9, 18);
    const second = [bravo, charlie, ...fillers.slice(9, 10)];

    const clientA = await pool.connect();
    const clientB = await pool.connect();
    try {
      const results = await Promise.allSettled([
        clientA.query('select public.community_add_group_members($1, $2, $3::uuid[])', [owner, groupId, first]),
        clientB.query('select public.community_add_group_members($1, $2, $3::uuid[])', [owner, groupId, second]),
      ]);
      expect(results.filter((result) => result.status === 'fulfilled').length).toBeGreaterThanOrEqual(1);
      expect((await members(groupId)).length).toBeLessThanOrEqual(20);
      const rejected = results.filter((result) => result.status === 'rejected') as PromiseRejectedResult[];
      for (const result of rejected) expect(result.reason).toMatchObject({ code: 'GRLIM' });
    } finally {
      clientA.release();
      clientB.release();
    }
  });

  it('transfers ownership to the longest member when the owner leaves', async () => {
    const groupId = await createGroup(owner, [bravo]);
    await pool.query('select public.community_add_group_members($1, $2, $3::uuid[])', [owner, groupId, [charlie]]);
    await pool.query('select public.community_leave_conversation($1, $2)', [owner, groupId]);

    expect(await members(groupId)).toEqual([
      { user_id: bravo, role: 'owner' },
      { user_id: charlie, role: 'member' },
    ]);
    const events = await systemEvents(groupId);
    expect(events[events.length - 1]).toMatchObject({ type: 'member_left', actor_id: owner, new_owner_id: bravo, new_owner_username: 'bravo' });
    await expectSqlState(pool.query('select public.community_leave_conversation($1, $2)', [owner, groupId]), 'P0002');
  });

  it('allows leaving while suspended but not leaving direct chats', async () => {
    const groupId = await createGroup(owner, [bravo]);
    await pool.query(`insert into public.community_suspensions (user_id, suspended_until) values ($1, now() + interval '1 day')`, [bravo]);
    await expect(pool.query('select public.community_leave_conversation($1, $2)', [bravo, groupId])).resolves.toBeTruthy();

    const direct = await pool.query('select public.community_get_or_create_direct($1, $2) as id', [owner, charlie]);
    await expectSqlState(pool.query('select public.community_leave_conversation($1, $2)', [owner, direct.rows[0].id]), '22023');
  });

  it('lets re-added members start with fresh read state', async () => {
    const groupId = await createGroup(owner, [bravo]);
    await pool.query('select public.community_remove_group_member($1, $2, $3)', [owner, groupId, bravo]);
    await pool.query('select public.community_add_group_members($1, $2, $3::uuid[])', [owner, groupId, [bravo]]);
    const row = await pool.query(
      'select left_at, removed_by, last_read_at from public.conversation_members where conversation_id = $1 and user_id = $2',
      [groupId, bravo],
    );
    expect(row.rows[0]).toEqual({ left_at: null, removed_by: null, last_read_at: null });
  });

  it('removes access for removed members (RLS) and keeps sending open for the rest', async () => {
    const groupId = await createGroup(owner, [bravo, charlie]);
    await pool.query('select public.community_remove_group_member($1, $2, $3)', [owner, groupId, bravo]);

    const asBravo = await inRole(pool, 'authenticated', bravo, (client) => client.query('select * from public.messages where conversation_id = $1', [groupId]));
    expect(asBravo.rows).toHaveLength(0);
    await expectSqlState(
      pool.query(`select public.community_send_message($1, $2, 'client-gone1', 'text', 'hi', null)`, [bravo, groupId]),
      'P0002',
    );
    await expect(pool.query(`select public.community_send_message($1, $2, 'client-still1', 'text', 'hi', null)`, [charlie, groupId])).resolves.toBeTruthy();
  });

  it('keeps an owner when the owner account is deleted', async () => {
    const groupId = await createGroup(owner, [bravo, charlie]);
    await pool.query('delete from auth.users where id = $1', [owner]);
    const remaining = await members(groupId);
    expect(remaining.filter((member) => member.role === 'owner')).toHaveLength(1);
    expect(remaining.map((member) => member.user_id).sort()).toEqual([bravo, charlie].sort());
  });

  it('denies client execution of group RPCs', async () => {
    const groupId = await createGroup(owner, [bravo]);
    for (const [sql, params] of [
      ['select public.community_create_group($1, $2, $3::uuid[])', [owner, 'x', [bravo]]],
      ['select public.community_rename_group($1, $2, $3)', [owner, groupId, 'x']],
      ['select public.community_leave_conversation($1, $2)', [owner, groupId]],
      ['select public.community_add_system_message($1, $2, $3)', [groupId, 'renamed', owner]],
    ] as const) {
      await expectSqlState(inRole(pool, 'authenticated', owner, (client) => client.query(sql, [...params])), '42501');
    }
  });
});
