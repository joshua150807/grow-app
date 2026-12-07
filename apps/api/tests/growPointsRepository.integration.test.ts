import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { guardedStatisticsDatabaseUrl } from './helpers/statisticsTestDatabase.js';
import {
  GROW_POINTS_TEARDOWN,
  GROW_POINTS_V2_EXTRA_STATE,
  PRODUCTION_PROFILE_POINTS_STATE,
} from './helpers/growPointsTestDatabase.js';
import { createGrowPointsRepository } from '../src/modules/growPoints/growPointsRepository.js';
import { createGrowPointsService } from '../src/modules/growPoints/growPointsService.js';
import { createAnswerQualityEvaluator } from '../src/modules/growPoints/quality/index.js';
import { createLeitfragenRepository } from '../src/modules/leitfragen/leitfragenRepository.js';
import { createLeitfragenService } from '../src/modules/leitfragen/leitfragenService.js';

const migrations = [
  '20261208120000_protect_profile_grow_points.sql',
  '20261208130000_grow_points_v2_ledger_and_coins.sql',
].map((name) => new URL(`../../../supabase/migrations/${name}`, import.meta.url));

describe('grow points repositories against Postgres', () => {
  let pool: Pool;
  let userId = randomUUID();
  const user = () => ({ id: userId, email: null, role: 'authenticated' });

  beforeAll(async () => {
    pool = new Pool({ connectionString: guardedStatisticsDatabaseUrl() });
    await pool.query(PRODUCTION_PROFILE_POINTS_STATE);
    await pool.query(GROW_POINTS_V2_EXTRA_STATE);
    for (const migration of migrations) await pool.query(await readFile(migration, 'utf8'));
  });

  beforeEach(async () => {
    userId = randomUUID();
    await pool.query(`insert into public.profiles (id, username, grow_points) values ($1, 'user', 0)`, [userId]);
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query(GROW_POINTS_TEARDOWN);
    await pool.end();
  });

  function service() {
    return createGrowPointsService(createGrowPointsRepository(pool), {
      enabled: true, qualityEvaluator: createAnswerQualityEvaluator({ ai: null }), warn: () => undefined,
    });
  }

  it('awards feedback end to end and shows it in the wallet', async () => {
    await pool.query(`insert into public.feedback (user_id, message) values ($1, 'Der Feed lädt bei mir manchmal sehr langsam.')`, [userId]);
    const first = await service().awardFeedback(user(), {});
    const second = await service().awardFeedback(user(), {});
    expect(first.growPoints).toMatchObject({ awarded: true, points: 5 });
    expect(second.growPoints).toMatchObject({ awarded: false, reason: 'no_feedback' });

    const wallet = await service().getWallet(user());
    expect(wallet).toMatchObject({ points: 5, pendingPoints: 5, availablePoints: 0, coins: 0 });
    expect(wallet.rules.find((rule) => rule.action === 'feedback_sent')?.todayPoints).toBe(5);
    expect(wallet.recentAwards[0]).toMatchObject({ reason: 'feedback_sent', points: 5, refType: 'feedback' });
  });

  it('records rejections for low-effort feedback', async () => {
    await pool.query(`insert into public.feedback (user_id, message) values ($1, 'gut')`, [userId]);
    expect((await service().awardFeedback(user(), {})).growPoints).toMatchObject({ awarded: false, reason: 'too_short' });
    const rejections = await pool.query('select action, reason_code from public.grow_point_rejections where user_id = $1', [userId]);
    expect(rejections.rows).toEqual([{ action: 'feedback_sent', reason_code: 'too_short' }]);
  });

  it('awards videos through the backend and the legacy RPC without double counting', async () => {
    const video = (await pool.query<{ id: string }>('insert into public.videos default values returning id')).rows[0]!.id;
    const result = await service().awardVideoWatch(user(), { videoId: video, durationSeconds: 20, watchedSeconds: 20 });
    expect(result.growPoints).toMatchObject({ awarded: true, points: 1 });
    const legacy = await pool.query(`select awarded from public.grow_points_award_video($1, $2)`, [userId, video]);
    expect(legacy.rows[0].awarded).toBe(false);
  });

  it('converts coins once enough points are past the hold period', async () => {
    await createGrowPointsRepository(pool).grant({
      userId, reason: 'training_completed', points: 1500, idempotencyKey: `seed:${userId}`, dailyPointsLimit: null,
    });
    await pool.query(`update public.grow_points_log set created_at = now() - interval '3 days' where user_id = $1`, [userId]);
    const result = await service().convertCoins(user(), { coins: 1, idempotencyKey: `convert-${userId}` });
    expect(result).toEqual({ converted: true, coins: 1, points: 500, availablePoints: 500 });
    await expect(service().convertCoins(user(), { coins: 1, idempotencyKey: `convert2-${userId}` }))
      .rejects.toMatchObject({ code: 'INSUFFICIENT_GROW_POINTS' });
    const wallet = await service().getWallet(user());
    expect(wallet).toMatchObject({ points: 500, coins: 1, lifetimeCoins: 1 });
  });

  it('saves Leitfragen answers with quality status and awards', async () => {
    const leitfragen = createLeitfragenService(createLeitfragenRepository(pool), service());
    const result = await leitfragen.saveAnswer(user(), { questionKey: 'body_q1' }, {
      answer: 'Ich möchte einen Marathon unter vier Stunden laufen und danach noch mit meinen Kindern spielen.',
    });
    expect(result.growPoints).toMatchObject({ awarded: true, points: 3 });
    expect(result.answer).toMatchObject({ quality_status: 'approved', awarded: true });

    const rejected = await leitfragen.saveAnswer(user(), { questionKey: 'body_q2' }, { answer: '1' });
    expect(rejected.growPoints).toMatchObject({ awarded: false, reason: 'too_short' });

    const listed = await leitfragen.list(user());
    expect(listed.answers.map((row) => [row.question_key, row.quality_status, row.awarded])).toEqual([
      ['body_q1', 'approved', true],
      ['body_q2', 'rejected', false],
    ]);
    expect((await pool.query('select grow_points from public.profiles where id = $1', [userId])).rows[0].grow_points).toBe(3);
  });
});
