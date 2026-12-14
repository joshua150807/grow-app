import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createFollowRepository } from '../src/modules/social/followRepository.js';
import { createFollowService } from '../src/modules/social/followService.js';
import { createShowcaseRepository } from '../src/modules/social/showcaseRepository.js';
import { createShowcaseService } from '../src/modules/social/showcaseService.js';
import { createVideoRepostRepository } from '../src/modules/social/videoRepostRepository.js';
import { createVideoRepostService } from '../src/modules/social/videoRepostService.js';
import {
  createPool,
  createUser,
  resetCommunityData,
  setupSocialDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const owner = '11111111-1111-4111-8111-111111111111';
const fan = '22222222-2222-4222-8222-222222222222';
const stranger = '33333333-3333-4333-8333-333333333333';
const noConsent = '44444444-4444-4444-8444-444444444444';
const asUser = (id: string) => ({ id, email: null, role: 'authenticated' });
const noAvatars = async () => new Map<string, string>();
const MIGRATION = new URL('../../../supabase/migrations/20270102120000_social_profile_showcase_reposts.sql', import.meta.url);
const ROLLBACK = new URL('../../../docs/profile-social/rollback_social_profile_showcase_reposts.sql', import.meta.url);

describe('profile cards and Seed reposts (PostgreSQL)', () => {
  let pool: Pool;
  let showcase: ReturnType<typeof createShowcaseService>;
  let reposts: ReturnType<typeof createVideoRepostService>;
  let follows: ReturnType<typeof createFollowService>;
  let activeVideo: string;
  let inactiveVideo: string;

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    showcase = createShowcaseService(createShowcaseRepository(pool));
    reposts = createVideoRepostService(createVideoRepostRepository(pool));
    follows = createFollowService(createFollowRepository(pool), noAvatars);
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    await createUser(pool, owner, 'owner');
    await createUser(pool, fan, 'fan');
    await createUser(pool, stranger, 'stranger');
    await createUser(pool, noConsent, 'no_consent', { consent: false });
    const videos = await pool.query<{ id: string }>(`
      insert into public.videos (title, video_url, thumbnail_url, is_active) values
        ('Aktiv', 'https://cdn/a.mp4', 'https://cdn/a.jpg', true),
        ('Inaktiv', 'https://cdn/b.mp4', null, false)
      returning id`);
    [activeVideo, inactiveVideo] = videos.rows.map((row) => row.id);
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await teardownCommunityDatabase(pool);
    } finally {
      await pool.end();
    }
  });

  it('is backend only and additive', async () => {
    const sql = (await readFile(MIGRATION, 'utf8')).toLowerCase();
    expect(sql).not.toMatch(/\bdrop\s+(table|column|constraint|policy|index|function)\b/);
    expect(sql).not.toMatch(/create policy/);
    expect(sql).not.toMatch(/grant\s+[^;]*to\s+(anon|authenticated)/);
    const grants = await pool.query(`
      select table_name, grantee from information_schema.role_table_grants
      where table_name in ('social_profile_showcase_items', 'social_video_reposts') and grantee in ('anon', 'authenticated')`);
    expect(grants.rows).toEqual([]);
  });

  it('stores, replaces and reads the cards in order', async () => {
    const saved = await showcase.replaceMyShowcase(asUser(owner), {
      goal: { title: '100-km-Ultra', comment: 'Im Sommer' },
      achievements: [{ title: 'Marathon' }, { title: 'Halbmarathon', comment: 'Unter 1:30' }],
      recommendations: [{ type: 'book', title: 'Atomic Habits', link: 'https://example.com/b' }],
    });
    expect(saved.goal?.title).toBe('100-km-Ultra');
    expect(saved.achievements.map((item) => item.title)).toEqual(['Marathon', 'Halbmarathon']);
    expect(saved.recommendations[0]).toMatchObject({ type: 'book', link: 'https://example.com/b', comment: '' });

    const replaced = await showcase.replaceMyShowcase(asUser(owner), {
      goal: null,
      achievements: [{ title: 'Ironman' }],
      recommendations: [],
    });
    expect(replaced).toMatchObject({ goal: null, recommendations: [] });
    expect(replaced.achievements.map((item) => item.title)).toEqual(['Ironman']);
    const count = await pool.query('select count(*)::int as n from public.social_profile_showcase_items where user_id = $1', [owner]);
    expect(count.rows[0].n).toBe(1);

    const seen = await showcase.getShowcase(asUser(stranger), { id: owner });
    expect(seen).toMatchObject({ visible: true, achievements: [{ title: 'Ironman' }] });
  });

  it('rejects rows the checks do not allow, even past the API', async () => {
    await expect(pool.query(
      `insert into public.social_profile_showcase_items (user_id, kind, position, title, link_url)
       values ($1, 'goal', 0, 'x', 'https://example.com')`, [owner],
    )).rejects.toThrow();
    await expect(pool.query(
      `insert into public.social_profile_showcase_items (user_id, kind, position, title)
       values ($1, 'goal', 1, 'x')`, [owner],
    )).rejects.toThrow();
    await expect(pool.query(
      `insert into public.social_profile_showcase_items (user_id, kind, position, title, recommendation_type, link_url)
       values ($1, 'recommendation', 0, 'x', 'book', 'http://example.com')`, [owner],
    )).rejects.toThrow();
  });

  it('limits the cards to followers and hides them across blocks', async () => {
    await showcase.replaceMyShowcase(asUser(owner), { goal: { title: 'Ziel' }, achievements: [], recommendations: [] });
    await follows.updateSettings(asUser(owner), { showcase_visibility: 'followers' });
    expect((await follows.getSettings(asUser(owner))).showcase_visibility).toBe('followers');
    // A new settings row keeps the profile private.
    expect((await follows.getSettings(asUser(owner))).is_private).toBe(true);

    expect((await showcase.getShowcase(asUser(stranger), { id: owner })).visible).toBe(false);
    expect((await showcase.getShowcase(asUser(owner), { id: owner })).goal?.title).toBe('Ziel');

    await follows.follow(asUser(fan), { user_id: owner });
    expect((await showcase.getShowcase(asUser(fan), { id: owner })).visible).toBe(false);
    await follows.acceptFollowRequest(asUser(owner), { userId: fan });
    expect((await showcase.getShowcase(asUser(fan), { id: owner })).visible).toBe(true);

    await follows.updateSettings(asUser(owner), { showcase_visibility: 'everyone' });
    expect((await showcase.getShowcase(asUser(stranger), { id: owner })).visible).toBe(true);
    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [owner, stranger]);
    expect((await showcase.getShowcase(asUser(stranger), { id: owner })).visible).toBe(false);
  });

  it('reposts active Seeds once and shows them by privacy', async () => {
    await reposts.repost(asUser(owner), { id: activeVideo });
    await reposts.repost(asUser(owner), { id: activeVideo });
    await expect(reposts.repost(asUser(owner), { id: inactiveVideo })).rejects.toMatchObject({ code: 'VIDEO_NOT_FOUND' });
    await expect(reposts.repost(asUser(noConsent), { id: activeVideo })).rejects.toMatchObject({ code: 'COMMUNITY_TERMS_REQUIRED' });

    expect(await reposts.repostedIds(asUser(owner), { ids: `${activeVideo},${inactiveVideo}` })).toEqual({ video_ids: [activeVideo] });
    const own = await reposts.listProfileReposts(asUser(owner), { id: owner }, {});
    expect(own.videos.map((video) => video.title)).toEqual(['Aktiv']);

    // Profiles start private: strangers see nothing, accepted followers do.
    await expect(reposts.listProfileReposts(asUser(stranger), { id: owner }, {})).rejects.toMatchObject({ code: 'PROFILE_PRIVATE' });
    await follows.follow(asUser(fan), { user_id: owner });
    await follows.acceptFollowRequest(asUser(owner), { userId: fan });
    expect((await reposts.listProfileReposts(asUser(fan), { id: owner }, {})).videos).toHaveLength(1);

    // A deactivated video disappears from the grid.
    await pool.query('update public.videos set is_active = false where id = $1', [activeVideo]);
    expect((await reposts.listProfileReposts(asUser(owner), { id: owner }, {})).videos).toEqual([]);

    await pool.query('update public.videos set is_active = true where id = $1', [activeVideo]);
    await reposts.unrepost(asUser(owner), { id: activeVideo });
    expect((await reposts.listProfileReposts(asUser(owner), { id: owner }, {})).videos).toEqual([]);
  });

  it('pages reposts with the cursor', async () => {
    const extra = await pool.query<{ id: string }>(`
      insert into public.videos (title, video_url, is_active)
      select 'V' || n, 'https://cdn/' || n || '.mp4', true from generate_series(1, 32) as n
      returning id`);
    for (const row of extra.rows) await reposts.repost(asUser(owner), { id: row.id });
    const first = await reposts.listProfileReposts(asUser(owner), { id: owner }, {});
    expect(first.videos).toHaveLength(30);
    expect(first.next_cursor).not.toBeNull();
    const second = await reposts.listProfileReposts(asUser(owner), { id: owner }, { cursor: first.next_cursor });
    expect(second.videos).toHaveLength(2);
    expect(second.next_cursor).toBeNull();
    const ids = new Set([...first.videos, ...second.videos].map((video) => video.id));
    expect(ids.size).toBe(32);
  });

  it('rolls back cleanly', async () => {
    await reposts.repost(asUser(owner), { id: activeVideo });
    await pool.query(await readFile(ROLLBACK, 'utf8'));
    const tables = await pool.query(`select to_regclass('public.social_video_reposts') as a, to_regclass('public.social_profile_showcase_items') as b`);
    expect(tables.rows[0]).toEqual({ a: null, b: null });
    // Re-apply so later tests and teardown see the full schema.
    await pool.query(await readFile(MIGRATION, 'utf8'));
  });
});
