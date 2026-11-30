import type { Pool } from 'pg';
import { createReportRepository } from '../src/modules/community/reportService.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createPool,
  createUser,
  inRole,
  resetCommunityData,
  setupCommunityDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const reporter = '11111111-1111-4111-8111-111111111111';
const offender = '22222222-2222-4222-8222-222222222222';
const outsider = '33333333-3333-4333-8333-333333333333';
const admin = '44444444-4444-4444-8444-444444444444';

async function expectSqlState(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ code });
}

describe('community reports PostgreSQL integration', () => {
  let pool: Pool;
  let conversationId: string;
  let messageId: string;

  beforeAll(async () => {
    pool = createPool();
    await setupCommunityDatabase(pool);
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    await createUser(pool, reporter, 'reporter');
    await createUser(pool, offender, 'offender');
    await createUser(pool, outsider, 'outsider');
    await createUser(pool, admin, 'boss');
    await pool.query(`update public.profiles set role = 'ceo' where id = $1`, [admin]);
    await pool.query('select public.community_send_friend_request($1, $2)', [reporter, offender]);
    await pool.query('select public.community_send_friend_request($1, $2)', [offender, reporter]);
    const direct = await pool.query('select public.community_get_or_create_direct($1, $2) as id', [reporter, offender]);
    conversationId = String(direct.rows[0].id);
    const sent = await pool.query(
      `select public.community_send_message($1, $2, 'client-bad01', 'text', 'nasty words', null) as result`,
      [offender, conversationId],
    );
    messageId = String(sent.rows[0].result.message_id);
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await teardownCommunityDatabase(pool);
    } finally {
      await pool.end();
    }
  });

  async function report(by: string, type: string, targetId: string, reason = 'harassment', note: string | null = null) {
    const result = await pool.query(
      'select public.community_create_report($1, $2, $3, $4, $5) as result',
      [by, type, targetId, reason, note],
    );
    return result.rows[0].result as { report_id: string; created: boolean };
  }

  async function review(reportId: string, status: string, action: string | null = null, days: number | null = null, by = admin) {
    await pool.query('select public.community_review_report($1, $2, $3, $4, $5, $6)', [by, reportId, status, 'checked', action, days]);
  }

  it('snapshots a reported message and links the sender', async () => {
    const created = await report(reporter, 'message', messageId, 'harassment', '  very rude  ');
    expect(created.created).toBe(true);
    const row = await pool.query('select target_user_id, note, snapshot, status from public.content_reports where id = $1', [created.report_id]);
    expect(row.rows[0]).toMatchObject({ target_user_id: offender, note: 'very rude', status: 'open' });
    expect(row.rows[0].snapshot).toMatchObject({ body: 'nasty words', sender_username: 'offender', conversation_id: conversationId });
  });

  it('keeps one open report per reporter and target', async () => {
    const first = await report(reporter, 'message', messageId);
    const second = await report(reporter, 'message', messageId, 'spam');
    expect(second).toEqual({ report_id: first.report_id, created: false });
    await review(first.report_id, 'dismissed');
    const third = await report(reporter, 'message', messageId);
    expect(third.created).toBe(true);
  });

  it('only lets members report messages and conversations, and never their own messages', async () => {
    await expectSqlState(report(outsider, 'message', messageId), 'P0002');
    await expectSqlState(report(outsider, 'conversation', conversationId), 'P0002');
    const own = await pool.query(
      `select public.community_send_message($1, $2, 'client-own01', 'text', 'mine', null) as result`,
      [reporter, conversationId],
    );
    await expectSqlState(report(reporter, 'message', own.rows[0].result.message_id), '22023');
    await expect(report(reporter, 'conversation', conversationId)).resolves.toMatchObject({ created: true });
  });

  it('allows reporting users, but not yourself or unknown users, and validates reasons and notes', async () => {
    await expect(report(outsider, 'user', offender, 'spam')).resolves.toMatchObject({ created: true });
    await expectSqlState(report(reporter, 'user', reporter), '22023');
    await expectSqlState(report(reporter, 'user', '55555555-5555-4555-8555-555555555555'), 'P0002');
    await expectSqlState(report(reporter, 'user', offender, 'because'), '22023');
    await expectSqlState(report(reporter, 'user', offender, 'spam', 'x'.repeat(1001)), '22023');
    await expectSqlState(report(reporter, 'post', offender), '22023');
  });

  it('keeps reporting possible while suspended or without consent, but caps 20 reports per day', async () => {
    await pool.query(`insert into public.community_suspensions (user_id, suspended_until) values ($1, now() + interval '1 day')`, [reporter]);
    await pool.query('delete from public.community_consents where user_id = $1', [reporter]);
    await expect(report(reporter, 'user', offender)).resolves.toMatchObject({ created: true });

    await pool.query(`
      insert into public.content_reports (reporter_id, target_type, target_id, reason, status)
      select $1, 'user', gen_random_uuid(), 'spam', 'dismissed' from generate_series(1, 19)
    `, [reporter]);
    await expectSqlState(report(reporter, 'user', outsider), 'GRRLM');
  });

  it('lets admins delete the reported message and keeps the snapshot', async () => {
    const created = await report(reporter, 'message', messageId);
    await review(created.report_id, 'actioned', 'delete_message');

    const message = await pool.query('select body, deleted_by from public.messages where id = $1', [messageId]);
    expect(message.rows[0]).toEqual({ body: null, deleted_by: admin });
    const row = await pool.query('select status, reviewed_by, resolution_action, snapshot from public.content_reports where id = $1', [created.report_id]);
    expect(row.rows[0]).toMatchObject({ status: 'actioned', reviewed_by: admin, resolution_action: 'delete_message' });
    expect(row.rows[0].snapshot.body).toBe('nasty words');
  });

  it('suspends the reported user, which blocks sending but not reporting or blocking', async () => {
    const created = await report(reporter, 'message', messageId);
    await review(created.report_id, 'actioned', 'suspend_user', 7);

    const suspension = await pool.query(`select suspended_until > now() + interval '6 days' as long_enough, created_by from public.community_suspensions where user_id = $1`, [offender]);
    expect(suspension.rows[0]).toEqual({ long_enough: true, created_by: admin });

    await expectSqlState(
      pool.query(`select public.community_send_message($1, $2, 'client-bad02', 'text', 'again', null)`, [offender, conversationId]),
      'GRSUS',
    );
    await expect(report(offender, 'user', reporter)).resolves.toMatchObject({ created: true });
    await expect(pool.query('select public.community_block_user($1, $2)', [offender, reporter])).resolves.toBeTruthy();

    await review(created.report_id, 'reviewed', 'lift_suspension');
    expect((await pool.query('select 1 from public.community_suspensions where user_id = $1', [offender])).rowCount).toBe(0);
  });

  it('never shortens an existing longer suspension', async () => {
    const created = await report(reporter, 'message', messageId);
    await review(created.report_id, 'actioned', 'suspend_user', 30);
    await review(created.report_id, 'actioned', 'suspend_user', 1);
    const row = await pool.query(`select suspended_until > now() + interval '29 days' as kept from public.community_suspensions where user_id = $1`, [offender]);
    expect(row.rows[0].kept).toBe(true);
  });

  it('rejects non-admins and invalid review input', async () => {
    const created = await report(reporter, 'message', messageId);
    await expectSqlState(review(created.report_id, 'actioned', null, null, reporter), 'GRFOR');
    await expectSqlState(review(created.report_id, 'open'), '22023');
    await expectSqlState(review(created.report_id, 'actioned', 'suspend_user', 0), '22023');
    await expectSqlState(review(created.report_id, 'actioned', 'nuke'), '22023');
    const userReport = await report(outsider, 'user', offender);
    await expectSqlState(review(userReport.report_id, 'actioned', 'delete_message'), '22023');
    await expectSqlState(review('55555555-5555-4555-8555-555555555555', 'dismissed'), 'P0002');
  });

  it('hides reports from clients and denies client RPC execution', async () => {
    await report(reporter, 'message', messageId);
    await expectSqlState(inRole(pool, 'authenticated', reporter, (client) => client.query('select * from public.content_reports')), '42501');
    await expectSqlState(inRole(pool, 'authenticated', reporter, (client) => client.query(
      `select public.community_create_report($1, 'user', $2, 'spam', null)`, [reporter, offender],
    )), '42501');
    await expectSqlState(inRole(pool, 'authenticated', admin, (client) => client.query(
      `select public.community_review_report($1, gen_random_uuid(), 'dismissed', null, null, null)`, [admin],
    )), '42501');
  });

  it('lists reports for admins with reporter, target and open counts', async () => {
    const repository = createReportRepository(pool, {} as never);
    const first = await report(reporter, 'message', messageId);
    await report(outsider, 'user', offender, 'spam');
    await review(first.report_id, 'actioned', 'suspend_user', 3);

    const open = await repository.listReports('open', 10, 0);
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({
      target_type: 'user',
      reporter_username: 'outsider',
      target_user_username: 'offender',
      target_user_open_reports: 1,
    });
    expect(open[0]!.target_user_suspended_until).toBeTruthy();
    expect(await repository.countOpenReports()).toBe(1);

    const all = await repository.listReports(null, 10, 0);
    expect(all.map((row) => row.status).sort()).toEqual(['actioned', 'open']);
    expect((await repository.getReport(first.report_id))!.resolution_action).toBe('suspend_user');
    expect(await repository.listReports(null, 1, 1)).toHaveLength(1);
  });
});
