import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { mapCommunityDbError } from '../src/modules/community/communityErrors.js';
import { createConversationRepository } from '../src/modules/community/conversationRepository.js';
import { callCommunityFunction } from '../src/modules/community/dbFunctions.js';
import { createPushRepository } from '../src/modules/community/pushRepository.js';
import { createReportRepository } from '../src/modules/community/reportService.js';
import { createSocialRepository } from '../src/modules/community/socialRepository.js';
import {
  createPool,
  createUser,
  resetCommunityData,
  setupCommunityDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const alpha = '11111111-1111-4111-8111-111111111111';
const bravo = '22222222-2222-4222-8222-222222222222';
const charlie = '33333333-3333-4333-8333-333333333333';

// Writes go straight to Postgres (no Supabase/PostgREST schema cache), see AGENTS.md.
describe('community repository writes over direct Postgres', () => {
  let pool: Pool;

  beforeAll(async () => {
    pool = createPool();
    await setupCommunityDatabase(pool);
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    await createUser(pool, alpha, 'alpha', { consent: false });
    await createUser(pool, bravo, 'bravo');
    await createUser(pool, charlie, 'charlie');
    await pool.query(`update public.profiles set role = 'ceo' where id = $1`, [charlie]);
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await teardownCommunityDatabase(pool);
    } finally {
      await pool.end();
    }
  });

  it('accepts the guidelines and keeps custom SQLSTATEs mappable', async () => {
    const social = createSocialRepository(pool);
    const missingConsent = await social.sendFriendRequest(alpha, bravo).catch((error) => error);
    expect(mapCommunityDbError(missingConsent)).toMatchObject({ statusCode: 403, code: 'COMMUNITY_TERMS_REQUIRED' });

    await social.acceptTerms(alpha, '2026-12-v1');
    expect((await social.getCommunityState(alpha)).terms_version).toBe('2026-12-v1');
  });

  it('runs the full friend, chat, group, report and push flow through the repositories', async () => {
    const social = createSocialRepository(pool);
    const conversations = createConversationRepository(pool);
    const reports = createReportRepository(pool);
    const push = createPushRepository(pool);
    await social.acceptTerms(alpha, '2026-12-v1');

    const request = await social.sendFriendRequest(alpha, bravo);
    expect(request).toMatchObject({ status: 'pending' });
    await expect(social.respondFriendRequest(bravo, request.friendship_id, true)).resolves.toMatchObject({ status: 'accepted', user_id: alpha });
    await social.sendFriendRequest(alpha, charlie);
    await social.sendFriendRequest(charlie, alpha);

    const directId = await conversations.getOrCreateDirect(alpha, bravo);
    expect(typeof directId).toBe('string');
    const sent = await conversations.sendMessage(alpha, directId, { client_message_id: 'client-pg01', kind: 'text', body: 'Hi' });
    expect(sent).toMatchObject({ inserted: true });
    await conversations.markRead(bravo, directId, sent.message_id);
    await conversations.setMute(bravo, directId, 'infinity');
    await conversations.setMute(bravo, directId, null);

    const groupId = await conversations.createGroup(alpha, 'Crew', [bravo, charlie]);
    await conversations.renameGroup(alpha, groupId, 'Morning Crew');
    await conversations.removeGroupMember(alpha, groupId, charlie);
    expect(await conversations.addGroupMembers(alpha, groupId, [charlie])).toBe(1);
    await conversations.leaveConversation(charlie, groupId);

    const report = await reports.createReport(bravo, { target_type: 'message', target_id: sent.message_id, reason: 'spam' });
    expect(report).toMatchObject({ created: true });
    await reports.reviewReport(charlie, report.report_id, { status: 'actioned', action: 'delete_message' });
    expect(await conversations.deleteMessage(alpha, sent.message_id).catch((error) => mapCommunityDbError(error, {
      notFound: { code: 'MESSAGE_NOT_FOUND', message: 'x' },
    }))).toMatchObject({ statusCode: 404 });

    await push.upsertToken(alpha, 'ExponentPushToken[pg-test]', 'ios', '1.0.10');
    await push.deleteTokens(['ExponentPushToken[pg-test]']);
    await social.blockUser(alpha, bravo);
    await social.unblockUser(alpha, bravo);
  });

  it('rejects anything but whitelisted community function and parameter names', async () => {
    await expect(callCommunityFunction(pool, 'pg_sleep', {})).rejects.toThrow(/Invalid community function name/);
    await expect(callCommunityFunction(pool, 'community_accept_terms; drop table x', {})).rejects.toThrow(/Invalid/);
    await expect(callCommunityFunction(pool, 'community_accept_terms', { 'x); drop': 1 })).rejects.toThrow(/Invalid community function parameter/);
  });
});
