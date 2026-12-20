import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { FollowRepository, SocialProfileRow } from '../src/modules/social/followRepository.js';
import { canViewContent, createFollowService } from '../src/modules/social/followService.js';
import { encodeCursor } from '../src/modules/community/cursor.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const otherId = '22222222-2222-4222-8222-222222222222';
const verify: AuthTokenVerifier = async (token) => token === 'me' ? me : null;
const headers = { authorization: 'Bearer me' };

const profileRow: SocialProfileRow = {
  id: otherId,
  username: 'bravo',
  avatar_path: `${otherId}/avatar.png`,
  bio: 'hi',
  is_private: true,
  blocked_by_me: false,
  follow_status: null,
  follows_you_status: null,
  friendship_status: null,
  friendship_requester_id: null,
  followers_count: 3,
  following_count: 5,
  posts_count: 2,
};

function repository(overrides: Partial<FollowRepository> = {}): FollowRepository {
  return {
    getProfile: vi.fn(async () => profileRow),
    listFollows: vi.fn(async () => []),
    getPrivacy: vi.fn(async () => true),
    getStoryReplies: vi.fn(async () => 'everyone' as const),
    setStoryReplies: vi.fn(async () => undefined),
    getTagPermission: vi.fn(async () => 'everyone' as const),
    setTagPermission: vi.fn(async () => undefined),
    getShowcaseVisibility: vi.fn(async () => 'everyone' as const),
    setShowcaseVisibility: vi.fn(async () => undefined),
    follow: vi.fn(async () => ({ status: 'pending' as const })),
    unfollow: vi.fn(async () => undefined),
    respondFollowRequest: vi.fn(async () => ({ status: 'accepted' as const })),
    removeFollower: vi.fn(async () => undefined),
    setPrivacy: vi.fn(async (_userId: string, isPrivate: boolean) => ({ is_private: isPrivate, accepted_requests: 0 })),
    ...overrides,
  };
}

const signAvatars = vi.fn(async (paths: Array<string | null | undefined>) => new Map(
  paths.filter((path): path is string => Boolean(path)).map((path) => [path, `https://signed/${path}`]),
));

function app(repo: FollowRepository, options: { socialEnabled?: boolean } = {}) {
  return buildApp({
    authTokenVerifier: verify,
    socialEnabled: options.socialEnabled ?? true,
    rateLimit: { disabled: true },
    followService: createFollowService(repo, signAvatars),
  });
}

const ROUTES: Array<['GET' | 'POST' | 'DELETE' | 'PATCH', string]> = [
  ['GET', `/v1/social/profiles/${otherId}`],
  ['GET', `/v1/social/profiles/${otherId}/followers`],
  ['GET', `/v1/social/profiles/${otherId}/following`],
  ['POST', '/v1/social/follows'],
  ['DELETE', `/v1/social/follows/${otherId}`],
  ['GET', '/v1/social/follow-requests'],
  ['POST', `/v1/social/follow-requests/${otherId}/accept`],
  ['POST', `/v1/social/follow-requests/${otherId}/decline`],
  ['DELETE', `/v1/social/followers/${otherId}`],
  ['GET', '/v1/social/me/settings'],
  ['PATCH', '/v1/social/me/settings'],
];

describe('social follows API', () => {
  it.each(ROUTES)('requires auth for %s %s', async (method, url) => {
    const server = app(repository());
    const response = await server.inject({ method, url, payload: method === 'GET' || method === 'DELETE' ? undefined : {} });
    expect(response.statusCode).toBe(401);
  });

  it.each(ROUTES)('answers 404 for %s %s while SOCIAL_ENABLED is off', async (method, url) => {
    const repo = repository();
    const server = app(repo, { socialEnabled: false });
    const response = await server.inject({ method, url, headers, payload: method === 'GET' || method === 'DELETE' ? undefined : {} });
    expect(response.statusCode).toBe(404);
    expect(repo.getProfile).not.toHaveBeenCalled();
    expect(repo.follow).not.toHaveBeenCalled();
  });

  it('returns a private profile without content access and with counts', async () => {
    const server = app(repository());
    const response = await server.inject({ method: 'GET', url: `/v1/social/profiles/${otherId}`, headers });
    expect(response.statusCode).toBe(200);
    expect(response.json().profile).toEqual({
      id: otherId,
      username: 'bravo',
      avatar_url: `https://signed/${otherId}/avatar.png`,
      bio: 'hi',
      is_self: false,
      is_private: true,
      blocked_by_me: false,
      follow_status: 'none',
      follows_you: false,
      requested_you: false,
      friendship: 'none',
      can_view_content: false,
      counts: { posts: 2, followers: 3, following: 5 },
    });
  });

  it('answers 404 when the profile is hidden (unknown or blocked me)', async () => {
    const server = app(repository({ getProfile: vi.fn(async () => null) }));
    const response = await server.inject({ method: 'GET', url: `/v1/social/profiles/${otherId}`, headers });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('USER_NOT_FOUND');
  });

  it('refuses follower lists of private profiles I do not follow', async () => {
    const repo = repository();
    const server = app(repo);
    const response = await server.inject({ method: 'GET', url: `/v1/social/profiles/${otherId}/followers`, headers });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('PROFILE_PRIVATE');
    expect(repo.listFollows).not.toHaveBeenCalled();
  });

  it('pages follower lists with a keyset cursor', async () => {
    const rows = Array.from({ length: 31 }, (_, index) => ({
      id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      username: `user${index}`,
      avatar_path: null,
      followed_at: `2026-12-07 10:00:${String(59 - index).padStart(2, '0')}.000001+00`,
      viewer_follow_status: index === 0 ? 'accepted' as const : null,
    }));
    const repo = repository({
      getProfile: vi.fn(async () => ({ ...profileRow, is_private: false })),
      listFollows: vi.fn(async () => rows),
    });
    const server = app(repo);
    const response = await server.inject({ method: 'GET', url: `/v1/social/profiles/${otherId}/followers`, headers });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.users).toHaveLength(30);
    expect(body.users[0]).toMatchObject({ username: 'user0', follow_status: 'accepted' });
    expect(body.users[1].follow_status).toBe('none');
    expect(body.next_cursor).toBe(encodeCursor({ t: rows[29]!.followed_at, id: rows[29]!.id }));
    expect(repo.listFollows).toHaveBeenCalledWith('followers', me.id, otherId, null, 31);

    await server.inject({ method: 'GET', url: `/v1/social/profiles/${otherId}/following?cursor=${body.next_cursor}`, headers });
    expect(repo.listFollows).toHaveBeenLastCalledWith('following', me.id, otherId, { t: rows[29]!.followed_at, id: rows[29]!.id }, 31);
  });

  it('rejects a broken cursor', async () => {
    const server = app(repository({ getProfile: vi.fn(async () => ({ ...profileRow, is_private: false })) }));
    const response = await server.inject({ method: 'GET', url: `/v1/social/profiles/${otherId}/followers?cursor=%%%`, headers });
    expect(response.statusCode).toBe(400);
  });

  it('follows and maps database errors', async () => {
    const repo = repository();
    const server = app(repo);
    const created = await server.inject({ method: 'POST', url: '/v1/social/follows', headers, payload: { user_id: otherId } });
    expect(created.statusCode).toBe(201);
    expect(created.json().follow).toEqual({ user_id: otherId, status: 'pending' });
    expect(repo.follow).toHaveBeenCalledWith(me.id, otherId);

    const terms = app(repository({ follow: vi.fn(async () => { throw Object.assign(new Error('x'), { code: 'GRTOS' }); }) }));
    expect((await terms.inject({ method: 'POST', url: '/v1/social/follows', headers, payload: { user_id: otherId } })).json().error.code).toBe('COMMUNITY_TERMS_REQUIRED');

    const capped = app(repository({ follow: vi.fn(async () => { throw Object.assign(new Error('x'), { code: 'GRRLM' }); }) }));
    expect((await capped.inject({ method: 'POST', url: '/v1/social/follows', headers, payload: { user_id: otherId } })).statusCode).toBe(429);

    const missing = app(repository({ follow: vi.fn(async () => { throw Object.assign(new Error('x'), { code: 'P0002' }); }) }));
    expect((await missing.inject({ method: 'POST', url: '/v1/social/follows', headers, payload: { user_id: otherId } })).json().error.code).toBe('USER_NOT_FOUND');
  });

  it('validates input strictly', async () => {
    const server = app(repository());
    expect((await server.inject({ method: 'POST', url: '/v1/social/follows', headers, payload: { user_id: 'nope' } })).statusCode).toBe(400);
    expect((await server.inject({ method: 'POST', url: '/v1/social/follows', headers, payload: { user_id: otherId, extra: 1 } })).statusCode).toBe(400);
    expect((await server.inject({ method: 'PATCH', url: '/v1/social/me/settings', headers, payload: { is_private: 'yes' } })).statusCode).toBe(400);
  });

  it('handles requests, followers and privacy', async () => {
    const repo = repository();
    const server = app(repo);
    expect((await server.inject({ method: 'POST', url: `/v1/social/follow-requests/${otherId}/accept`, headers })).json().follow).toEqual({ user_id: otherId, status: 'accepted' });
    expect(repo.respondFollowRequest).toHaveBeenCalledWith(me.id, otherId, true);
    expect((await server.inject({ method: 'POST', url: `/v1/social/follow-requests/${otherId}/decline`, headers })).statusCode).toBe(204);
    expect(repo.respondFollowRequest).toHaveBeenLastCalledWith(me.id, otherId, false);
    expect((await server.inject({ method: 'DELETE', url: `/v1/social/followers/${otherId}`, headers })).statusCode).toBe(204);
    expect((await server.inject({ method: 'DELETE', url: `/v1/social/follows/${otherId}`, headers })).statusCode).toBe(204);
    expect((await server.inject({ method: 'GET', url: '/v1/social/follow-requests', headers })).json()).toEqual({ users: [], next_cursor: null });
    expect(repo.listFollows).toHaveBeenCalledWith('requests', me.id, me.id, null, 31);
    expect((await server.inject({ method: 'GET', url: '/v1/social/me/settings', headers })).json()).toEqual({ settings: { is_private: true, story_replies: 'everyone', tag_permission: 'everyone', showcase_visibility: 'everyone' } });
    const patched = await server.inject({ method: 'PATCH', url: '/v1/social/me/settings', headers, payload: { is_private: false } });
    expect(patched.json()).toEqual({ settings: { is_private: false, accepted_requests: 0, story_replies: 'everyone', tag_permission: 'everyone', showcase_visibility: 'everyone' } });
    expect(repo.setStoryReplies).not.toHaveBeenCalled();

    // S18b: story replies setting alone leaves privacy untouched.
    const replies = await server.inject({ method: 'PATCH', url: '/v1/social/me/settings', headers, payload: { story_replies: 'following' } });
    expect(replies.json()).toEqual({ settings: { is_private: true, accepted_requests: 0, story_replies: 'following', tag_permission: 'everyone', showcase_visibility: 'everyone' } });
    expect(repo.setStoryReplies).toHaveBeenCalledWith(me.id, 'following');
    expect(repo.setPrivacy).toHaveBeenCalledTimes(1);
    expect((await server.inject({ method: 'PATCH', url: '/v1/social/me/settings', headers, payload: { story_replies: 'friends' } })).statusCode).toBe(400);
    expect((await server.inject({ method: 'PATCH', url: '/v1/social/me/settings', headers, payload: {} })).statusCode).toBe(400);

    // S20: who may tag me.
    const tagging = await server.inject({ method: 'PATCH', url: '/v1/social/me/settings', headers, payload: { tag_permission: 'off' } });
    expect(tagging.json().settings.tag_permission).toBe('off');
    expect(repo.setTagPermission).toHaveBeenCalledWith(me.id, 'off');
    expect(repo.setStoryReplies).toHaveBeenCalledTimes(1);
    expect((await server.inject({ method: 'PATCH', url: '/v1/social/me/settings', headers, payload: { tag_permission: 'friends' } })).statusCode).toBe(400);

    // Profil-Redesign: who sees the profile cards.
    const showcase = await server.inject({ method: 'PATCH', url: '/v1/social/me/settings', headers, payload: { showcase_visibility: 'followers' } });
    expect(showcase.json().settings.showcase_visibility).toBe('followers');
    expect(repo.setShowcaseVisibility).toHaveBeenCalledWith(me.id, 'followers');
    expect((await server.inject({ method: 'PATCH', url: '/v1/social/me/settings', headers, payload: { showcase_visibility: 'friends' } })).statusCode).toBe(400);

    const gone = app(repository({ respondFollowRequest: vi.fn(async () => { throw Object.assign(new Error('x'), { code: 'P0002' }); }) }));
    expect((await gone.inject({ method: 'POST', url: `/v1/social/follow-requests/${otherId}/accept`, headers })).json().error.code).toBe('FOLLOW_REQUEST_NOT_FOUND');
  });
});

describe('canViewContent', () => {
  const base = { id: otherId, is_private: true, blocked_by_me: false, follow_status: null } as const;
  it('follows owner / public / accepted-follower rules and never crosses a block', () => {
    expect(canViewContent(otherId, base)).toBe(true);
    expect(canViewContent(me.id, base)).toBe(false);
    expect(canViewContent(me.id, { ...base, follow_status: 'pending' })).toBe(false);
    expect(canViewContent(me.id, { ...base, follow_status: 'accepted' })).toBe(true);
    expect(canViewContent(me.id, { ...base, is_private: false })).toBe(true);
    expect(canViewContent(me.id, { ...base, is_private: false, blocked_by_me: true })).toBe(false);
  });
});
