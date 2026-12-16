import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPeopleRepository } from '../src/modules/community/peopleRepository.js';
import { createPeopleService } from '../src/modules/community/peopleService.js';
import { createPresenceRepository } from '../src/modules/community/presenceRepository.js';
import { createPresenceService } from '../src/modules/community/presenceService.js';
import { createSocialRepository } from '../src/modules/community/socialRepository.js';
import { createCommunitySocialService } from '../src/modules/community/socialService.js';
import {
  createPool,
  createUser,
  inRole,
  resetCommunityData,
  setupSocialDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const me = '11111111-1111-4111-8111-111111111111';
const kevin = '22222222-2222-4222-8222-222222222222';
const josh = '33333333-3333-4333-8333-333333333333';
const fof = '44444444-4444-4444-8444-444444444444';
const fan = '55555555-5555-4555-8555-555555555555';
const mate = '66666666-6666-4666-8666-666666666666';
const local = '77777777-7777-4777-8777-777777777777';
const faraway = '88888888-8888-4888-8888-888888888888';
const privateLocal = '99999999-9999-4999-8999-999999999999';
const asUser = (id: string) => ({ id, email: null, role: 'authenticated' });
const noAvatars = async () => new Map<string, string>();
const MIGRATION = new URL('../../../supabase/migrations/20261227120000_community_people_suggestions.sql', import.meta.url);
const ROLLBACK = new URL('../../../docs/community/rollback_community_people_suggestions.sql', import.meta.url);

describe('community people suggestions and mutual friends (PostgreSQL, B9)', () => {
  let pool: Pool;
  let people: ReturnType<typeof createPeopleService>;
  let settings: ReturnType<typeof createPresenceService>;
  let social: ReturnType<typeof createCommunitySocialService>;

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    people = createPeopleService(createPeopleRepository(pool), noAvatars);
    settings = createPresenceService(createPresenceRepository(() => pool));
    social = createCommunitySocialService(createSocialRepository(pool), noAvatars);
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    for (const [id, name] of [
      [me, 'me'], [kevin, 'kevin'], [josh, 'josh'], [fof, 'fof'], [fan, 'fan'],
      [mate, 'mate'], [local, 'local'], [faraway, 'faraway'], [privateLocal, 'private_local'],
    ] as const) await createUser(pool, id, name);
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

  async function follow(follower: string, followee: string, status = 'accepted') {
    await pool.query('insert into public.follows (follower_id, followee_id, status) values ($1, $2, $3)', [follower, followee, status]);
  }

  async function makePublic(...ids: string[]) {
    for (const id of ids) {
      await pool.query(`insert into public.social_profile_settings (user_id, is_private) values ($1, false)
        on conflict (user_id) do update set is_private = false`, [id]);
    }
  }

  async function zone(id: string, timeZone: string) {
    await people.rememberTimeZone(asUser(id), timeZone);
  }

  async function group(...members: string[]) {
    const { rows } = await pool.query<{ id: string }>(
      `insert into public.conversations (type, created_by, title) values ('group', $1, 'Abendrunde') returning id`,
      [members[0]],
    );
    for (const member of members) {
      await pool.query(`insert into public.conversation_members (conversation_id, user_id, role) values ($1, $2, $3)`,
        [rows[0]!.id, member, member === members[0] ? 'owner' : 'member']);
    }
  }

  const ids = async (viewer = me) => (await people.listSuggestions(asUser(viewer))).suggestions.map((item) => `${item.user.username}:${item.reason}:${item.mutual_count}`);

  it('suggests friends of friends, followers, group mates and people from the same region', async () => {
    await befriend(me, kevin);
    await befriend(me, josh);
    await befriend(kevin, fof);
    await befriend(josh, fof);
    await follow(fan, me);
    await group(mate, me);
    await makePublic(local, faraway, privateLocal);
    await zone(me, 'Europe/Berlin');
    await zone(local, 'Europe/Berlin');
    await zone(privateLocal, 'Europe/Berlin');
    await pool.query('update public.social_profile_settings set is_private = true where user_id = $1', [privateLocal]);
    await zone(faraway, 'America/New_York');

    expect(await ids()).toEqual(['fof:mutual_friends:2', 'fan:follows_you:0', 'mate:group:0', 'local:nearby:0']);

    // Mutual friends in the profile, the search and as a list (like Instagram).
    const profile = await social.getUser(asUser(me), { id: fof });
    expect(profile.mutual_friends).toEqual({ count: 2, preview: ['josh', 'kevin'] });
    expect((await social.searchUsers(asUser(me), { q: 'fof' }))[0]).toMatchObject({ mutual_friend_count: 2 });
    expect(await people.mutualFriends(asUser(me), { id: fof })).toEqual({
      count: 2,
      users: [{ id: josh, username: 'josh', avatar_url: null }, { id: kevin, username: 'kevin', avatar_url: null }],
    });
  });

  it('never suggests friends, people I follow or asked, blocked, suspended, opted-out or dismissed people', async () => {
    await befriend(me, kevin);
    for (const id of [fof, fan, mate, local, faraway, privateLocal]) await befriend(kevin, id);
    expect(await ids()).toHaveLength(6);

    await follow(me, fof);
    await follow(me, fan, 'pending');
    await pool.query('select public.community_block_user($1, $2)', [mate, me]);
    await pool.query(`insert into public.community_suspensions (user_id, suspended_until, reason) values ($1, now() + interval '1 day', 'spam')`, [local]);
    await settings.updateSettings(asUser(faraway), { allow_suggestions: false });
    await people.dismiss(asUser(me), { userId: privateLocal });
    expect(await ids()).toEqual([]);
    expect((await settings.getSettings(asUser(faraway))).settings.allow_suggestions).toBe(false);

    // A dismissal ends after 60 days; a friend request removes them again.
    await pool.query(`update public.community_suggestion_dismissals set dismissed_at = now() - interval '61 days'`);
    expect(await ids()).toEqual(['private_local:mutual_friends:1']);
    await pool.query('select public.community_send_friend_request($1, $2)', [me, privateLocal]);
    expect(await ids()).toEqual([]);
  });

  it('falls back to recently active public profiles without a time zone, and needs the community rules', async () => {
    await makePublic(local, faraway);
    await pool.query(`insert into public.community_presence (user_id, last_active_at) values ($1, now()), ($2, now() - interval '40 days')`, [local, faraway]);
    expect(await ids()).toEqual(['local:new_people:0']);
    await pool.query('delete from public.community_consents where user_id = $1', [local]);
    expect(await ids()).toEqual([]);
  });

  it('hides mutual friends of people who blocked me and ignores invalid time zones', async () => {
    await befriend(me, kevin);
    await befriend(kevin, fof);
    await pool.query('select public.community_block_user($1, $2)', [fof, me]);
    await expect(people.mutualFriends(asUser(me), { id: fof })).rejects.toMatchObject({ code: 'USER_NOT_FOUND' });

    await zone(me, 'Europe/Berlin');
    await zone(me, 'not a zone');
    const { rows } = await pool.query('select time_zone from public.community_user_settings where user_id = $1', [me]);
    expect(rows[0]).toEqual({ time_zone: 'Europe/Berlin' });
  });

  it('keeps the dismissals away from app clients', async () => {
    for (const role of ['anon', 'authenticated'] as const) {
      await expect(inRole(pool, role, me, (client) => client.query('select * from public.community_suggestion_dismissals')))
        .rejects.toMatchObject({ code: '42501' });
    }
  });

  it('rollback removes the table and columns and allows re-applying', async () => {
    await pool.query(await readFile(ROLLBACK, 'utf8'));
    const { rows } = await pool.query(`
      select to_regclass('public.community_suggestion_dismissals') as dismissals,
        (select count(*)::int from information_schema.columns where table_name = 'community_user_settings' and column_name in ('allow_suggestions', 'time_zone')) as columns
    `);
    expect(rows[0]).toEqual({ dismissals: null, columns: 0 });
    await pool.query(await readFile(MIGRATION, 'utf8'));
    expect(await ids()).toEqual([]);
  });
});
