import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { createReportService, type AdminReportRow, type ReportRepository, type SocialReportTargets } from '../src/modules/community/reportService.js';

const user = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const jwtAdmin = { id: '22222222-2222-4222-8222-222222222222', email: null, role: 'admin' };
const ceo = { id: '33333333-3333-4333-8333-333333333333', email: null, role: 'authenticated' };
const targetId = '44444444-4444-4444-8444-444444444444';
const reportId = '55555555-5555-4555-8555-555555555555';
const verify: AuthTokenVerifier = async (token) => ({ user, jwtAdmin, ceo } as Record<string, typeof user>)[token] ?? null;
const roles: Record<string, string> = { [user.id]: 'user', [jwtAdmin.id]: 'user', [ceo.id]: 'ceo' };

const reportRow: AdminReportRow = {
  id: reportId,
  target_type: 'message',
  target_id: targetId,
  reason: 'harassment',
  note: null,
  snapshot: { body: 'nasty' },
  status: 'open',
  created_at: '2026-12-01 10:00:00+00',
  reviewed_at: null,
  resolution_note: null,
  resolution_action: null,
  reporter_id: user.id,
  reporter_username: 'reporter',
  target_user_id: targetId,
  target_user_username: 'offender',
  target_user_open_reports: 2,
  target_user_suspended_until: null,
};

function repository(overrides: Partial<ReportRepository> = {}): ReportRepository {
  return {
    createReport: vi.fn(async () => ({ report_id: reportId, created: true })),
    listReports: vi.fn(async () => [reportRow]),
    countOpenReports: vi.fn(async () => 1),
    getReport: vi.fn(async () => ({ ...reportRow, status: 'actioned' as const })),
    reviewReport: vi.fn(async () => undefined),
    createSocialReport: vi.fn(async () => ({ report_id: reportId, created: true })),
    setResolutionAction: vi.fn(async () => undefined),
    ...overrides,
  };
}

function app(repo: ReportRepository, options: { communityEnabled?: boolean; rateLimitDisabled?: boolean } = {}) {
  return buildApp({
    authTokenVerifier: verify,
    communityEnabled: options.communityEnabled ?? true,
    rateLimit: { disabled: options.rateLimitDisabled ?? true },
    reportService: createReportService(repo, async (id) => roles[id] ?? null),
  });
}

const auth = (token: string) => ({ authorization: `Bearer ${token}` });

describe('community reports API', () => {
  it('creates reports with 201 and returns 200 for an existing open report', async () => {
    const repo = repository();
    const server = app(repo);
    const payload = { target_type: 'message', target_id: targetId, reason: 'harassment', note: '  rude ' };
    const created = await server.inject({ method: 'POST', url: '/v1/reports', headers: auth('user'), payload });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual({ report: { id: reportId, status: 'open' } });
    expect(repo.createReport).toHaveBeenCalledWith(user.id, { target_type: 'message', target_id: targetId, reason: 'harassment', note: 'rude' });
    await server.close();

    const duplicate = app(repository({ createReport: vi.fn(async () => ({ report_id: reportId, created: false })) }));
    expect((await duplicate.inject({ method: 'POST', url: '/v1/reports', headers: auth('user'), payload })).statusCode).toBe(200);
    await duplicate.close();
  });

  it.each([
    [{ target_type: 'video', target_id: targetId, reason: 'spam' }],
    [{ target_type: 'user', target_id: 'nope', reason: 'spam' }],
    [{ target_type: 'user', target_id: targetId, reason: 'boring' }],
    [{ target_type: 'user', target_id: targetId, reason: 'spam', note: 'x'.repeat(1001) }],
    [{ target_type: 'user', target_id: targetId, reason: 'spam', extra: true }],
  ])('validates report payloads %#', async (payload) => {
    const repo = repository();
    const server = app(repo);
    expect((await server.inject({ method: 'POST', url: '/v1/reports', headers: auth('user'), payload })).statusCode).toBe(400);
    expect(repo.createReport).not.toHaveBeenCalled();
    await server.close();
  });

  it.each([
    ['P0002', 404, 'NOT_FOUND'],
    ['GRRLM', 429, 'RATE_LIMITED'],
    ['22023', 400, 'BAD_REQUEST'],
  ])('maps report errors %s', async (code, status, appCode) => {
    const server = app(repository({ createReport: vi.fn(async () => { throw { code }; }) }));
    const response = await server.inject({ method: 'POST', url: '/v1/reports', headers: auth('user'), payload: { target_type: 'user', target_id: targetId, reason: 'spam' } });
    expect(response.statusCode).toBe(status);
    expect(response.json().error.code).toBe(appCode);
    await server.close();
  });

  it('requires auth, respects the kill switch for reporting and rate limits it', async () => {
    const server = app(repository(), { rateLimitDisabled: false });
    expect((await server.inject({ method: 'POST', url: '/v1/reports' })).statusCode).toBe(401);
    const payload = { target_type: 'user', target_id: targetId, reason: 'spam' };
    for (let index = 0; index < 10; index += 1) {
      expect((await server.inject({ method: 'POST', url: '/v1/reports', headers: auth('user'), payload })).statusCode).toBe(201);
    }
    expect((await server.inject({ method: 'POST', url: '/v1/reports', headers: auth('user'), payload })).statusCode).toBe(429);
    await server.close();

    const off = app(repository(), { communityEnabled: false });
    expect((await off.inject({ method: 'POST', url: '/v1/reports', headers: auth('user'), payload })).statusCode).toBe(404);
    expect((await off.inject({ method: 'GET', url: '/v1/admin/reports', headers: auth('ceo') })).statusCode).toBe(200);
    await off.close();
  });

  it('only lets profile admins/CEOs moderate, ignoring JWT role claims', async () => {
    const repo = repository();
    const server = app(repo);
    for (const token of ['user', 'jwtAdmin']) {
      expect((await server.inject({ method: 'GET', url: '/v1/admin/reports', headers: auth(token) })).statusCode).toBe(403);
      expect((await server.inject({ method: 'PATCH', url: `/v1/admin/reports/${reportId}`, headers: auth(token), payload: { status: 'dismissed' } })).statusCode).toBe(403);
    }
    expect(repo.listReports).not.toHaveBeenCalled();
    expect(repo.reviewReport).not.toHaveBeenCalled();
    await server.close();
  });

  it('lists reports with paging and open count', async () => {
    const repo = repository({ listReports: vi.fn(async () => [reportRow, { ...reportRow, id: targetId }]) });
    const server = app(repo);
    const response = await server.inject({ method: 'GET', url: '/v1/admin/reports?status=open&limit=1&page=2', headers: auth('ceo') });
    expect(response.statusCode).toBe(200);
    expect(repo.listReports).toHaveBeenCalledWith('open', 2, 2);
    expect(response.json()).toMatchObject({ open_count: 1, pagination: { limit: 1, page: 2, has_more: true } });
    expect(response.json().reports).toHaveLength(1);

    await server.inject({ method: 'GET', url: '/v1/admin/reports?status=all', headers: auth('ceo') });
    expect(repo.listReports).toHaveBeenLastCalledWith(null, 51, 0);
    expect((await server.inject({ method: 'GET', url: '/v1/admin/reports?status=weird', headers: auth('ceo') })).statusCode).toBe(400);
    await server.close();
  });

  it('reviews reports with actions', async () => {
    const repo = repository();
    const server = app(repo);
    const response = await server.inject({
      method: 'PATCH',
      url: `/v1/admin/reports/${reportId}`,
      headers: auth('ceo'),
      payload: { status: 'actioned', action: 'suspend_user', suspend_days: 7, resolution_note: 'Beleidigung' },
    });
    expect(response.statusCode).toBe(200);
    expect(repo.reviewReport).toHaveBeenCalledWith(ceo.id, reportId, { status: 'actioned', action: 'suspend_user', suspend_days: 7, resolution_note: 'Beleidigung' });
    expect(response.json().report.status).toBe('actioned');

    const missingDays = await server.inject({ method: 'PATCH', url: `/v1/admin/reports/${reportId}`, headers: auth('ceo'), payload: { status: 'actioned', action: 'suspend_user' } });
    expect(missingDays.statusCode).toBe(400);
    const badStatus = await server.inject({ method: 'PATCH', url: `/v1/admin/reports/${reportId}`, headers: auth('ceo'), payload: { status: 'open' } });
    expect(badStatus.statusCode).toBe(400);
    await server.close();
  });

  it.each([
    ['P0002', 404, 'REPORT_NOT_FOUND'],
    ['GRFOR', 403, 'FORBIDDEN'],
    ['22023', 400, 'BAD_REQUEST'],
  ])('maps review errors %s', async (code, status, appCode) => {
    const server = app(repository({ reviewReport: vi.fn(async () => { throw { code }; }) }));
    const response = await server.inject({ method: 'PATCH', url: `/v1/admin/reports/${reportId}`, headers: auth('ceo'), payload: { status: 'dismissed' } });
    expect(response.statusCode).toBe(status);
    expect(response.json().error.code).toBe(appCode);
    await server.close();
  });
});

describe('social content reports (S7)', () => {
  const postId = '66666666-6666-4666-8666-666666666666';
  const authorId = '77777777-7777-4777-8777-777777777777';

  function socialTargets(overrides: Partial<SocialReportTargets> = {}): SocialReportTargets {
    return {
      resolve: vi.fn(async () => ({ target_user_id: authorId, snapshot: { caption: 'hi', post_id: postId } })),
      remove: vi.fn(async () => true),
      previewUrls: vi.fn(async () => ['https://media/thumb.jpg']),
      ...overrides,
    };
  }

  function socialApp(repo: ReportRepository, targets: SocialReportTargets | null) {
    return buildApp({
      authTokenVerifier: verify,
      communityEnabled: true,
      rateLimit: { disabled: true },
      reportService: createReportService(repo, async (id) => roles[id] ?? null, targets),
    });
  }

  it('stores post reports with the resolved author and snapshot', async () => {
    const repo = repository();
    const targets = socialTargets();
    const server = socialApp(repo, targets);
    const response = await server.inject({
      method: 'POST', url: '/v1/reports', headers: auth('user'),
      payload: { target_type: 'post', target_id: postId, reason: 'sexual' },
    });
    expect(response.statusCode).toBe(201);
    expect(targets.resolve).toHaveBeenCalledWith(user.id, 'post', postId);
    expect(repo.createSocialReport).toHaveBeenCalledWith(
      user.id,
      { target_type: 'post', target_id: postId, reason: 'sexual' },
      { target_user_id: authorId, snapshot: { caption: 'hi', post_id: postId } },
    );
    expect(repo.createReport).not.toHaveBeenCalled();
    await server.close();
  });

  it('reports notes through the social targets (B7)', async () => {
    const repo = repository();
    const targets = socialTargets({ resolve: vi.fn(async () => ({ target_user_id: authorId, snapshot: { note_body: 'Abendrunde?' } })) });
    const server = socialApp(repo, targets);
    const response = await server.inject({
      method: 'POST', url: '/v1/reports', headers: auth('user'),
      payload: { target_type: 'note', target_id: postId, reason: 'harassment' },
    });
    expect(response.statusCode).toBe(201);
    expect(targets.resolve).toHaveBeenCalledWith(user.id, 'note', postId);
    expect(repo.createSocialReport).toHaveBeenCalledWith(
      user.id,
      { target_type: 'note', target_id: postId, reason: 'harassment' },
      { target_user_id: authorId, snapshot: { note_body: 'Abendrunde?' } },
    );
    await server.close();
  });

  it('answers 404 for content the reporter may not see, and without social targets', async () => {
    for (const targets of [socialTargets({ resolve: vi.fn(async () => null) }), null]) {
      const repo = repository();
      const server = socialApp(repo, targets);
      const response = await server.inject({
        method: 'POST', url: '/v1/reports', headers: auth('user'),
        payload: { target_type: 'comment', target_id: postId, reason: 'hate' },
      });
      expect(response.statusCode).toBe(404);
      expect(repo.createSocialReport).not.toHaveBeenCalled();
      await server.close();
    }
  });

  it('removes reported content, closes the report and lists previews', async () => {
    const socialRow = { ...reportRow, target_type: 'post' as const, target_id: postId, snapshot: { caption: 'hi' } };
    const repo = repository({ getReport: vi.fn(async () => socialRow), listReports: vi.fn(async () => [socialRow]) });
    const targets = socialTargets();
    const server = socialApp(repo, targets);
    const response = await server.inject({
      method: 'PATCH', url: `/v1/admin/reports/${reportId}`, headers: auth('ceo'),
      payload: { status: 'actioned', action: 'remove_content', resolution_note: 'Nacktheit' },
    });
    expect(response.statusCode).toBe(200);
    expect(targets.remove).toHaveBeenCalledWith(ceo.id, 'post', postId, 'Nacktheit');
    expect(repo.reviewReport).toHaveBeenCalled();
    expect(repo.setResolutionAction).toHaveBeenCalledWith(reportId, 'remove_content');
    expect(response.json().report.preview_urls).toEqual(['https://media/thumb.jpg']);

    const list = await server.inject({ method: 'GET', url: '/v1/admin/reports', headers: auth('ceo') });
    expect(list.json().reports[0].preview_urls).toEqual(['https://media/thumb.jpg']);
    await server.close();
  });

  it('refuses remove_content on chat reports', async () => {
    const repo = repository({ getReport: vi.fn(async () => reportRow) });
    const targets = socialTargets();
    const server = socialApp(repo, targets);
    const response = await server.inject({
      method: 'PATCH', url: `/v1/admin/reports/${reportId}`, headers: auth('ceo'),
      payload: { status: 'actioned', action: 'remove_content' },
    });
    expect(response.statusCode).toBe(400);
    expect(targets.remove).not.toHaveBeenCalled();
    expect(repo.reviewReport).not.toHaveBeenCalled();
    await server.close();
  });
});

describe('B4: reported photo messages', () => {
  const photoRow = { ...reportRow, snapshot: { body: null, image_upload_ids: ['u1', 'u2'] } };

  it('shows previews of the reported photos and releases them after the decision', async () => {
    const previews = vi.fn(async (ids: string[]) => ids.map((id) => `https://r2/${id}`));
    const release = vi.fn(async () => undefined);
    const repo = repository({
      listReports: vi.fn(async () => [photoRow]),
      getReport: vi.fn(async () => ({ ...photoRow, status: 'actioned' as const })),
    });
    const server = buildApp({
      authTokenVerifier: verify,
      communityEnabled: true,
      rateLimit: { disabled: true },
      reportService: createReportService(repo, async (id) => roles[id] ?? null, null, previews, release),
    });
    const list = await server.inject({ method: 'GET', url: '/v1/admin/reports', headers: auth('ceo') });
    expect(previews).toHaveBeenCalledWith(['u1', 'u2']);
    expect(list.json().reports[0].preview_urls).toEqual(['https://r2/u1', 'https://r2/u2']);

    const review = await server.inject({ method: 'PATCH', url: `/v1/admin/reports/${reportId}`, headers: auth('ceo'), payload: { status: 'dismissed' } });
    expect(review.statusCode).toBe(200);
    expect(release).toHaveBeenCalledWith(reportRow.target_id);
    await server.close();
  });

  it('lists text message reports without previews', async () => {
    const previews = vi.fn(async () => ['x']);
    const server = buildApp({
      authTokenVerifier: verify,
      communityEnabled: true,
      rateLimit: { disabled: true },
      reportService: createReportService(repository(), async (id) => roles[id] ?? null, null, previews),
    });
    const list = await server.inject({ method: 'GET', url: '/v1/admin/reports', headers: auth('ceo') });
    expect(list.json().reports[0].preview_urls).toEqual([]);
    expect(previews).not.toHaveBeenCalled();
    await server.close();
  });
});

describe('B6: reported GIF messages', () => {
  it('shows the GIPHY link as preview and ignores foreign links', async () => {
    const gifRow = { ...reportRow, snapshot: { body: 'GIF', gif_url: 'https://media2.giphy.com/media/abc/200w.gif' } };
    const evilRow = { ...reportRow, id: '99999999-9999-4999-8999-999999999999', snapshot: { body: 'GIF', gif_url: 'https://evil.test/x.gif' } };
    const server = buildApp({
      authTokenVerifier: verify,
      communityEnabled: true,
      rateLimit: { disabled: true },
      reportService: createReportService(repository({ listReports: vi.fn(async () => [gifRow, evilRow]) }), async (id) => roles[id] ?? null, null, vi.fn(async () => [])),
    });
    const list = await server.inject({ method: 'GET', url: '/v1/admin/reports', headers: auth('ceo') });
    expect(list.json().reports[0].preview_urls).toEqual(['https://media2.giphy.com/media/abc/200w.gif']);
    expect(list.json().reports[1].preview_urls).toEqual([]);
    await server.close();
  });
});
