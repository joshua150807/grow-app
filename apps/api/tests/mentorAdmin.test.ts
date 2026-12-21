import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { MentorAdminOverviewRows, MentorAdminRepository } from '../src/modules/mentor/admin/mentorAdminRepository.js';
import { createMentorAdminService } from '../src/modules/mentor/admin/mentorAdminService.js';

const admin = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'a@example.com', role: 'authenticated' };
const ceoClaim = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', email: 'c@example.com', role: 'ceo' };
const member = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', email: 'b@example.com', role: 'authenticated' };

const verifier: AuthTokenVerifier = async (token) => (
  token === 'admin' ? admin : token === 'ceo' ? ceoClaim : token === 'member' ? member : null
);

const rows: MentorAdminOverviewRows = {
  consentedUsers: 12,
  weeklyReviewEnabledUsers: 9,
  activeMemories: 40,
  days: [
    { date: '2026-12-19', messages: 5, activeUsers: 2, inputTokens: 1000, outputTokens: 200 },
    { date: '2026-12-21', messages: 7, activeUsers: 3, inputTokens: 3000, outputTokens: 500 },
  ],
  activeUsers: 4,
  feedback: [
    { rating: 1, reason: null, count: 8 },
    { rating: -1, reason: 'too_long', count: 2 },
    { rating: -1, reason: null, count: 1 },
  ],
  actions: [
    { type: 'todos.create', status: 'executed', count: 3 },
    { type: 'todos.create', status: 'rejected', count: 1 },
    { type: 'training_plan.create', status: 'proposed', count: 2 },
  ],
  weeklyReviews: [{ status: 'done', count: 6 }, { status: 'skipped', count: 2 }],
};

function setup(options: { mentorEnabled?: boolean } = {}) {
  const calls: { fromDate: string; toDate: string; since: Date }[] = [];
  const repository: MentorAdminRepository = {
    async getProfileRole(userId) { return userId === admin.id ? 'admin' : 'user'; },
    async overview(input) { calls.push(input); return rows; },
  };
  const app = buildApp({
    authTokenVerifier: verifier,
    mentorEnabled: options.mentorEnabled ?? true,
    mentorAdminService: createMentorAdminService({
      repository,
      config: { MENTOR_QUOTA_TIME_ZONE: 'Europe/Berlin' },
      now: () => new Date('2026-12-21T10:00:00Z'),
    }),
  });
  const get = (url: string, token?: string) => app.inject({
    method: 'GET', url, headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  return { app, get, calls };
}

describe('mentor admin overview (P4d)', () => {
  it('returns aggregates with a gap-free daily series for admins', async () => {
    const { app, get, calls } = setup();
    const response = await get('/v1/admin/mentor/overview?days=7', 'admin');
    expect(response.statusCode).toBe(200);
    const { overview } = response.json();
    expect(calls[0]).toMatchObject({ fromDate: '2026-12-15', toDate: '2026-12-21' });
    expect(overview.period).toEqual({ days: 7, from: '2026-12-15', to: '2026-12-21' });
    expect(overview.users).toEqual({ consented: 12, active: 4, weekly_review_enabled: 9 });
    expect(overview.messages.total).toBe(12);
    expect(overview.messages.per_day).toHaveLength(7);
    expect(overview.messages.per_day[4]).toEqual({ date: '2026-12-19', messages: 5, active_users: 2 });
    expect(overview.messages.per_day[5]).toEqual({ date: '2026-12-20', messages: 0, active_users: 0 });
    expect(overview.tokens).toEqual({ input: 4000, output: 700 });
    expect(overview.feedback).toEqual({
      up: 8,
      down: 3,
      reasons: { wrong: 0, unhelpful: 0, tone: 0, too_long: 2, other: 0, none: 1 },
    });
    expect(overview.actions).toMatchObject({ executed: 3, rejected: 1, proposed: 2, failed: 0 });
    expect(overview.actions.by_type).toEqual([
      { type: 'todos.create', total: 4, executed: 3 },
      { type: 'training_plan.create', total: 2, executed: 0 },
    ]);
    expect(overview.weekly_reviews).toEqual({ done: 6, skipped: 2, failed: 0, pending: 0 });
    expect(overview.memories).toEqual({ active: 40 });
    expect(JSON.stringify(overview)).not.toMatch(/aaaaaaaa|bbbbbbbb/);
    await app.close();
  });

  it('defaults to 30 days and accepts the ceo token claim', async () => {
    const { app, get } = setup();
    const response = await get('/v1/admin/mentor/overview', 'ceo');
    expect(response.statusCode).toBe(200);
    expect(response.json().overview.messages.per_day).toHaveLength(30);
    await app.close();
  });

  it('rejects members, anonymous calls and invalid periods', async () => {
    const { app, get, calls } = setup();
    expect((await get('/v1/admin/mentor/overview', 'member')).statusCode).toBe(403);
    expect((await get('/v1/admin/mentor/overview')).statusCode).toBe(401);
    expect((await get('/v1/admin/mentor/overview?days=365', 'admin')).statusCode).toBe(400);
    expect((await get('/v1/admin/mentor/overview?user=x', 'admin')).statusCode).toBe(400);
    expect(calls).toHaveLength(0);
    await app.close();
  });

  it('does not exist while the mentor is switched off', async () => {
    const { app, get } = setup({ mentorEnabled: false });
    expect((await get('/v1/admin/mentor/overview', 'admin')).statusCode).toBe(404);
    await app.close();
  });
});
