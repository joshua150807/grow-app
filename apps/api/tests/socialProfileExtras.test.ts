import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { ShowcaseAccessRow, ShowcaseItemRow, ShowcaseRepository } from '../src/modules/social/showcaseRepository.js';
import { isAllowedLink, showcaseInputSchema } from '../src/modules/social/showcaseSchemas.js';
import { canViewShowcase, createShowcaseService } from '../src/modules/social/showcaseService.js';
import type { RepostAccessRow, VideoRepostRepository } from '../src/modules/social/videoRepostRepository.js';
import { createVideoRepostService } from '../src/modules/social/videoRepostService.js';
import { encodeCursor } from '../src/modules/community/cursor.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const otherId = '22222222-2222-4222-8222-222222222222';
const videoId = '33333333-3333-4333-8333-333333333333';
const verify: AuthTokenVerifier = async (token) => token === 'me' ? me : null;
const headers = { authorization: 'Bearer me' };

const items: ShowcaseItemRow[] = [
  { id: 'a1', kind: 'goal', position: 0, title: '100-km-Ultra', comment: 'Im Sommer', recommendation_type: null, link_url: null },
  { id: 'a2', kind: 'achievement', position: 0, title: 'Marathon', comment: '', recommendation_type: null, link_url: null },
  { id: 'a3', kind: 'achievement', position: 1, title: 'Halbmarathon', comment: '', recommendation_type: null, link_url: null },
  { id: 'a4', kind: 'recommendation', position: 0, title: 'Atomic Habits', comment: 'Pflicht', recommendation_type: 'book', link_url: 'https://example.com/book' },
];

const publicAccess: ShowcaseAccessRow = { blocked: false, visibility: 'everyone', follow_status: null };

function showcaseRepo(overrides: Partial<ShowcaseRepository> = {}): ShowcaseRepository {
  return {
    getAccess: vi.fn(async () => publicAccess),
    listItems: vi.fn(async () => items),
    replaceItems: vi.fn(async () => items),
    ...overrides,
  };
}

const publicProfile: RepostAccessRow = { is_private: false, blocked_by_me: false, follow_status: null };

function repostRepo(overrides: Partial<VideoRepostRepository> = {}): VideoRepostRepository {
  return {
    getAccess: vi.fn(async () => publicProfile),
    repost: vi.fn(async () => true),
    unrepost: vi.fn(async () => undefined),
    listRepostedIds: vi.fn(async () => [videoId]),
    listProfileReposts: vi.fn(async () => [
      { id: videoId, title: 'Seed', video_url: 'https://cdn/v.mp4', thumbnail_url: null, reposted_at: '2026-12-14 10:00:00+00' },
    ]),
    ...overrides,
  };
}

function app(options: { showcase?: ShowcaseRepository; reposts?: VideoRepostRepository; socialEnabled?: boolean } = {}) {
  return buildApp({
    authTokenVerifier: verify,
    socialEnabled: options.socialEnabled ?? true,
    rateLimit: { disabled: true },
    showcaseService: createShowcaseService(options.showcase ?? showcaseRepo()),
    videoRepostService: createVideoRepostService(options.reposts ?? repostRepo()),
  });
}

const ROUTES: Array<['GET' | 'PUT' | 'DELETE', string]> = [
  ['GET', `/v1/social/profiles/${otherId}/showcase`],
  ['PUT', '/v1/social/me/showcase'],
  ['PUT', `/v1/social/videos/${videoId}/repost`],
  ['DELETE', `/v1/social/videos/${videoId}/repost`],
  ['GET', `/v1/social/videos/reposted?ids=${videoId}`],
  ['GET', `/v1/social/profiles/${otherId}/reposts`],
];

const validInput = {
  goal: { title: '100-km-Ultra', comment: 'Im Sommer' },
  achievements: [{ title: 'Marathon' }],
  recommendations: [{ type: 'youtube', title: 'Folge 12', link: 'https://youtube.com/watch?v=1' }],
};

describe('profile extras routes', () => {
  it.each(ROUTES)('requires auth for %s %s', async (method, url) => {
    const response = await app().inject({ method, url, payload: method === 'PUT' ? {} : undefined });
    expect(response.statusCode).toBe(401);
  });

  it.each(ROUTES)('is off with the social kill switch: %s %s', async (method, url) => {
    const response = await app({ socialEnabled: false }).inject({ method, url, headers, payload: method === 'PUT' ? validInput : undefined });
    expect(response.statusCode).toBe(404);
  });
});

describe('showcase input rules', () => {
  it('trims, folds titles and defaults comments', () => {
    const parsed = showcaseInputSchema.parse({
      goal: { title: '  Mein \n Ziel  ' },
      achievements: [],
      recommendations: [{ type: 'book', title: 'Buch', comment: ' gut ', link: '' }],
    });
    expect(parsed.goal).toEqual({ title: 'Mein Ziel', comment: '' });
    expect(parsed.recommendations[0]).toEqual({ type: 'book', title: 'Buch', comment: 'gut', link: null });
  });

  it('enforces limits', () => {
    const entry = { title: 'x' };
    expect(showcaseInputSchema.safeParse({ ...validInput, achievements: Array(10).fill(entry) }).success).toBe(true);
    expect(showcaseInputSchema.safeParse({ ...validInput, achievements: Array(11).fill(entry) }).success).toBe(false);
    const rec = { type: 'book', title: 'x' };
    expect(showcaseInputSchema.safeParse({ ...validInput, recommendations: Array(6).fill(rec) }).success).toBe(false);
    expect(showcaseInputSchema.safeParse({ ...validInput, goal: { title: '' } }).success).toBe(false);
    expect(showcaseInputSchema.safeParse({ ...validInput, goal: { title: 'x'.repeat(61) } }).success).toBe(false);
    expect(showcaseInputSchema.safeParse({ ...validInput, goal: { title: 'x', comment: 'y'.repeat(301) } }).success).toBe(false);
    expect(showcaseInputSchema.safeParse({ ...validInput, recommendations: [{ type: 'game', title: 'x' }] }).success).toBe(false);
    expect(showcaseInputSchema.safeParse({ ...validInput, extra: true }).success).toBe(false);
    expect(showcaseInputSchema.safeParse({ goal: null, achievements: [] }).success).toBe(false);
  });

  it('accepts only https links to real hosts', () => {
    expect(isAllowedLink('https://www.youtube.com/watch?v=abc')).toBe(true);
    expect(isAllowedLink('http://example.com')).toBe(false);
    expect(isAllowedLink('javascript:alert(1)')).toBe(false);
    expect(isAllowedLink('https://user:pw@example.com')).toBe(false);
    expect(isAllowedLink('https://127.0.0.1/x')).toBe(false);
    expect(isAllowedLink('https://localhost/x')).toBe(false);
    expect(isAllowedLink(`https://example.com/${'a'.repeat(500)}`)).toBe(false);
  });

  it('decides visibility', () => {
    expect(canViewShowcase(me.id, me.id, { blocked: true, visibility: 'followers', follow_status: null })).toBe(true);
    expect(canViewShowcase(me.id, otherId, { blocked: true, visibility: 'everyone', follow_status: 'accepted' })).toBe(false);
    expect(canViewShowcase(me.id, otherId, { blocked: false, visibility: 'everyone', follow_status: null })).toBe(true);
    expect(canViewShowcase(me.id, otherId, { blocked: false, visibility: 'followers', follow_status: 'pending' })).toBe(false);
    expect(canViewShowcase(me.id, otherId, { blocked: false, visibility: 'followers', follow_status: 'accepted' })).toBe(true);
  });
});

describe('showcase API', () => {
  it('returns the cards of a visible profile', async () => {
    const response = await app().inject({ method: 'GET', url: `/v1/social/profiles/${otherId}/showcase`, headers });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      showcase: {
        visible: true,
        goal: { id: 'a1', title: '100-km-Ultra', comment: 'Im Sommer' },
        achievements: [{ id: 'a2', title: 'Marathon', comment: '' }, { id: 'a3', title: 'Halbmarathon', comment: '' }],
        recommendations: [{ id: 'a4', type: 'book', title: 'Atomic Habits', comment: 'Pflicht', link: 'https://example.com/book' }],
      },
    });
  });

  it('hides the cards for non-followers and blocks without loading them', async () => {
    const repo = showcaseRepo({ getAccess: vi.fn(async () => ({ blocked: false, visibility: 'followers' as const, follow_status: null })) });
    const response = await app({ showcase: repo }).inject({ method: 'GET', url: `/v1/social/profiles/${otherId}/showcase`, headers });
    expect(response.json()).toEqual({ showcase: { visible: false, goal: null, achievements: [], recommendations: [] } });
    expect(repo.listItems).not.toHaveBeenCalled();
  });

  it('answers 404 for unknown profiles and 400 for bad ids', async () => {
    const repo = showcaseRepo({ getAccess: vi.fn(async () => null) });
    expect((await app({ showcase: repo }).inject({ method: 'GET', url: `/v1/social/profiles/${otherId}/showcase`, headers })).statusCode).toBe(404);
    expect((await app().inject({ method: 'GET', url: '/v1/social/profiles/nope/showcase', headers })).statusCode).toBe(400);
  });

  it('replaces only the own cards', async () => {
    const repo = showcaseRepo();
    const response = await app({ showcase: repo }).inject({ method: 'PUT', url: '/v1/social/me/showcase', headers, payload: validInput });
    expect(response.statusCode).toBe(200);
    expect(repo.replaceItems).toHaveBeenCalledWith(me.id, {
      goal: { title: '100-km-Ultra', comment: 'Im Sommer' },
      achievements: [{ title: 'Marathon', comment: '' }],
      recommendations: [{ type: 'youtube', title: 'Folge 12', comment: '', link: 'https://youtube.com/watch?v=1' }],
    });
    expect(response.json().showcase.visible).toBe(true);
  });

  it('refuses invalid input and blocked words', async () => {
    const repo = showcaseRepo();
    const server = app({ showcase: repo });
    const badLink = await server.inject({
      method: 'PUT', url: '/v1/social/me/showcase', headers,
      payload: { ...validInput, recommendations: [{ type: 'book', title: 'x', link: 'http://example.com' }] },
    });
    expect(badLink.statusCode).toBe(400);
    const blocked = await server.inject({
      method: 'PUT', url: '/v1/social/me/showcase', headers,
      payload: { ...validInput, goal: { title: 'Heil Hitler' } },
    });
    expect(blocked.statusCode).toBe(422);
    expect(blocked.json().error.code).toBe('SHOWCASE_NOT_ALLOWED');
    expect(repo.replaceItems).not.toHaveBeenCalled();
  });
});

describe('Seed reposts API', () => {
  it('reposts and removes a repost', async () => {
    const repo = repostRepo();
    const server = app({ reposts: repo });
    const put = await server.inject({ method: 'PUT', url: `/v1/social/videos/${videoId}/repost`, headers });
    expect(put.json()).toEqual({ reposted: true });
    expect(repo.repost).toHaveBeenCalledWith(me.id, videoId);
    const del = await server.inject({ method: 'DELETE', url: `/v1/social/videos/${videoId}/repost`, headers });
    expect(del.json()).toEqual({ reposted: false });
    expect(repo.unrepost).toHaveBeenCalledWith(me.id, videoId);
  });

  it('answers 404 for inactive videos and maps guideline errors', async () => {
    const missing = app({ reposts: repostRepo({ repost: vi.fn(async () => false) }) });
    const response = await missing.inject({ method: 'PUT', url: `/v1/social/videos/${videoId}/repost`, headers });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('VIDEO_NOT_FOUND');

    const terms = app({ reposts: repostRepo({ repost: vi.fn(async () => { throw Object.assign(new Error('x'), { code: 'GRTOS' }); }) }) });
    expect((await terms.inject({ method: 'PUT', url: `/v1/social/videos/${videoId}/repost`, headers })).statusCode).toBe(403);
  });

  it('reports which videos the viewer reposted', async () => {
    const repo = repostRepo();
    const response = await app({ reposts: repo }).inject({ method: 'GET', url: `/v1/social/videos/reposted?ids=${videoId},${videoId}`, headers });
    expect(response.json()).toEqual({ video_ids: [videoId] });
    expect(repo.listRepostedIds).toHaveBeenCalledWith(me.id, [videoId]);
    const tooMany = Array.from({ length: 51 }, (_, i) => `33333333-3333-4333-8333-${String(i).padStart(12, '0')}`).join(',');
    expect((await app().inject({ method: 'GET', url: `/v1/social/videos/reposted?ids=${tooMany}`, headers })).statusCode).toBe(400);
  });

  it('lists the reposts of a visible profile with a cursor', async () => {
    const rows = Array.from({ length: 31 }, (_, i) => ({
      id: `44444444-4444-4444-8444-${String(i).padStart(12, '0')}`,
      title: null,
      video_url: 'https://cdn/v.mp4',
      thumbnail_url: 'https://cdn/t.jpg',
      reposted_at: '2026-12-14 10:00:00+00',
    }));
    const repo = repostRepo({ listProfileReposts: vi.fn(async () => rows) });
    const response = await app({ reposts: repo }).inject({ method: 'GET', url: `/v1/social/profiles/${otherId}/reposts`, headers });
    const body = response.json();
    expect(body.videos).toHaveLength(30);
    expect(body.videos[0].title).toBe('');
    expect(body.next_cursor).toBe(encodeCursor({ t: rows[29].reposted_at, id: rows[29].id }));
    expect(repo.listProfileReposts).toHaveBeenCalledWith(otherId, null, 31);
  });

  it('keeps private and blocked profiles closed', async () => {
    const privateRepo = repostRepo({ getAccess: vi.fn(async () => ({ is_private: true, blocked_by_me: false, follow_status: 'pending' as const })) });
    const closed = await app({ reposts: privateRepo }).inject({ method: 'GET', url: `/v1/social/profiles/${otherId}/reposts`, headers });
    expect(closed.statusCode).toBe(403);
    expect(privateRepo.listProfileReposts).not.toHaveBeenCalled();

    const followerRepo = repostRepo({ getAccess: vi.fn(async () => ({ is_private: true, blocked_by_me: false, follow_status: 'accepted' as const })) });
    expect((await app({ reposts: followerRepo }).inject({ method: 'GET', url: `/v1/social/profiles/${otherId}/reposts`, headers })).statusCode).toBe(200);

    const blockedRepo = repostRepo({ getAccess: vi.fn(async () => ({ is_private: false, blocked_by_me: true, follow_status: null })) });
    expect((await app({ reposts: blockedRepo }).inject({ method: 'GET', url: `/v1/social/profiles/${otherId}/reposts`, headers })).statusCode).toBe(403);

    const goneRepo = repostRepo({ getAccess: vi.fn(async () => null) });
    expect((await app({ reposts: goneRepo }).inject({ method: 'GET', url: `/v1/social/profiles/${otherId}/reposts`, headers })).statusCode).toBe(404);

    // Own private profile is always visible.
    const ownRepo = repostRepo({ getAccess: vi.fn(async () => ({ is_private: true, blocked_by_me: false, follow_status: null })) });
    expect((await app({ reposts: ownRepo }).inject({ method: 'GET', url: `/v1/social/profiles/${me.id}/reposts`, headers })).statusCode).toBe(200);
  });
});
