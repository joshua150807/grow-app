import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createConversationRepository } from '../src/modules/community/conversationRepository.js';
import { createVideoRepository } from '../src/modules/community/videoShareService.js';
import {
  createPool,
  createUser,
  resetCommunityData,
  setupCommunityDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const userC = '33333333-3333-4333-8333-333333333333';

describe('community conversation repository reads (PostgreSQL)', () => {
  let pool: Pool;
  let repository: ReturnType<typeof createConversationRepository>;

  beforeAll(async () => {
    pool = createPool();
    await setupCommunityDatabase(pool);
    repository = createConversationRepository(pool, {} as never);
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
    await befriend(first, second);
    const result = await pool.query('select public.community_get_or_create_direct($1, $2) as id', [first, second]);
    return String(result.rows[0].id);
  }

  async function send(sender: string, conversationId: string, body: string) {
    const result = await pool.query(
      `select public.community_send_message($1, $2, $3, 'text', $4, null) as result`,
      [sender, conversationId, `client-${Math.random().toString(36).slice(2, 12)}`, body],
    );
    return String(result.rows[0].result.message_id);
  }

  it('pages through messages with identical timestamps without gaps or duplicates', async () => {
    const conversationId = await direct(userA, userB);
    await pool.query(`
      insert into public.messages (conversation_id, sender_id, kind, body, client_message_id, created_at)
      select $1, $2, 'text', 'm' || g, 'bulk-' || lpad(g::text, 6, '0'), '2026-12-01 10:00:00.123456+00'
      from generate_series(1, 7) g
    `, [conversationId, userA]);

    const seen: string[] = [];
    let cursor: { t: string; id: string } | null = null;
    for (let page = 0; page < 5; page += 1) {
      const rows = await repository.listMessages(userA, conversationId, { direction: cursor ? 'before' : 'latest', cursor }, 3);
      if (rows.length === 0) break;
      seen.push(...rows.map((row) => row.id));
      const last = rows[rows.length - 1]!;
      expect(last.created_at).toContain('.123456');
      cursor = { t: last.created_at, id: last.id };
    }
    expect(seen).toHaveLength(7);
    expect(new Set(seen).size).toBe(7);

    const newest = await repository.listMessages(userA, conversationId, { direction: 'latest', cursor: null }, 1);
    const oldest = await repository.listMessages(userA, conversationId, { direction: 'before', cursor: { t: newest[0]!.created_at, id: newest[0]!.id } }, 10);
    const forward = await repository.listMessages(userA, conversationId, { direction: 'after', cursor: { t: oldest[oldest.length - 1]!.created_at, id: oldest[oldest.length - 1]!.id } }, 10);
    expect(forward.map((row) => row.id)).toEqual([...oldest.slice(0, -1).map((row) => row.id)].reverse().concat(newest[0]!.id));
  });

  it('only returns the client id to the sender and hides messages from blocked senders', async () => {
    const conversationId = await direct(userA, userB);
    await send(userA, conversationId, 'from a');
    await send(userB, conversationId, 'from b');

    const asA = await repository.listMessages(userA, conversationId, { direction: 'latest', cursor: null }, 10);
    const own = asA.find((row) => row.sender_id === userA)!;
    const other = asA.find((row) => row.sender_id === userB)!;
    expect(own.client_message_id).toMatch(/^client-/);
    expect(other.client_message_id).toBeNull();
    expect(other.sender_username).toBe('bravo');

    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [userA, userB]);
    const filtered = await repository.listMessages(userA, conversationId, { direction: 'latest', cursor: null }, 10);
    expect(filtered.map((row) => row.body)).toEqual(['from a']);
  });

  it('lists conversations by activity with previews, unread counts and send permission', async () => {
    const ab = await direct(userA, userB);
    const ac = await direct(userA, userC);
    await send(userB, ab, 'hello a');
    await send(userB, ab, 'again');
    await send(userC, ac, 'yo');

    const list = await repository.listConversations(userA, null, 10);
    expect(list.map((row) => row.id)).toEqual([ac, ab]);
    const abRow = list.find((row) => row.id === ab)!;
    expect(abRow).toMatchObject({ peer_username: 'bravo', unread_count: 2, can_send: true, member_count: 2 });
    expect(abRow.last_message).toMatchObject({ body: 'again', kind: 'text', deleted: false });
    expect(await repository.countUnread(userA)).toBe(3);

    const lastAb = await repository.listMessages(userA, ab, { direction: 'latest', cursor: null }, 1);
    await pool.query('select public.community_mark_read($1, $2, $3)', [userA, ab, lastAb[0]!.id]);
    expect(await repository.countUnread(userA)).toBe(1);

    const page = await repository.listConversations(userA, { t: list[0]!.sort_at, id: list[0]!.id }, 10);
    expect(page.map((row) => row.id)).toEqual([ab]);

    await pool.query('select public.community_remove_friend($1, $2)', [userA, userB]);
    expect((await repository.getConversation(userA, ab))!.can_send).toBe(false);
  });

  it('hides empty direct conversations and conversations with people I blocked', async () => {
    const ab = await direct(userA, userB);
    expect(await repository.listConversations(userA, null, 10)).toEqual([]);
    await send(userB, ab, 'hi');
    expect((await repository.listConversations(userA, null, 10)).map((row) => row.id)).toEqual([ab]);
    await pool.query('select public.community_block_user($1, $2)', [userA, userB]);
    expect(await repository.listConversations(userA, null, 10)).toEqual([]);
    expect(await repository.countUnread(userA)).toBe(0);
    expect((await repository.listConversations(userB, null, 10)).map((row) => row.can_send)).toEqual([false]);
  });

  it('checks active membership and lists members', async () => {
    const ab = await direct(userA, userB);
    expect(await repository.isActiveMember(userA, ab)).toBe(true);
    expect(await repository.isActiveMember(userC, ab)).toBe(false);
    expect((await repository.listMembers(ab)).map((row) => row.username).sort()).toEqual(['alpha', 'bravo']);
    expect(await repository.getConversation(userC, ab)).toBeNull();
  });

  it('includes video details for shares and marks unavailable ones', async () => {
    const ab = await direct(userA, userB);
    const video = await pool.query(`insert into public.videos (title, thumbnail_url, is_active) values ('Clip', 'https://t', true) returning id`);
    const shared = await pool.query(
      `select public.community_send_message($1, $2, 'client-video1', 'video_share', null, $3) as result`,
      [userA, ab, video.rows[0].id],
    );
    const id = shared.rows[0].result.message_id;
    expect(await repository.getMessage(userB, id)).toMatchObject({ kind: 'video_share', video_title: 'Clip', video_available: true, client_message_id: null });
    await pool.query('update public.videos set is_active = false');
    expect(await repository.getMessage(userB, id)).toMatchObject({ video_available: false });
  });

  it('finds only active videos for sharing and the single video view', async () => {
    const videos = createVideoRepository(pool);
    const active = await pool.query(`insert into public.videos (title, video_url, thumbnail_url, is_active) values ('Clip', 'https://v', 'https://t', true) returning id`);
    const inactive = await pool.query(`insert into public.videos (title, is_active) values ('Old', false) returning id`);
    expect(await videos.findActiveVideo(active.rows[0].id)).toEqual({ id: active.rows[0].id, title: 'Clip', video_url: 'https://v', thumbnail_url: 'https://t' });
    expect(await videos.findActiveVideo(inactive.rows[0].id)).toBeNull();
  });
});
