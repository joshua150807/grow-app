import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { SocialRepository, UserProfileRow } from '../src/modules/community/socialRepository.js';
import { createCommunitySocialService, relationshipFor } from '../src/modules/community/socialService.js';
import { COMMUNITY_TERMS_VERSION } from '../src/modules/community/socialSchemas.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const otherId = '22222222-2222-4222-8222-222222222222';
const requestId = '33333333-3333-4333-8333-333333333333';
const verify: AuthTokenVerifier = async (token) => token === 'me' ? me : null;
const headers = { authorization: 'Bearer me' };

const profileRow: UserProfileRow = {
  id: otherId,
  username: 'bravo',
  avatar_path: `${otherId}/avatar.png`,
  bio: 'hi',
  friendship_id: null,
  friendship_status: null,
  requester_id: null,
  blocked_by_me: false,
};

function repository(overrides: Partial<SocialRepository> = {}): SocialRepository {
  return {
    getCommunityState: vi.fn(async () => ({ terms_version: COMMUNITY_TERMS_VERSION, accepted_at: '2026-12-01', suspended_until: null })),
    searchUsers: vi.fn(async () => []),
    findUserIdsByUsername: vi.fn(async () => [otherId]),
    getUserProfile: vi.fn(async () => profileRow),
    listFriends: vi.fn(async () => []),
    listFriendRequests: vi.fn(async () => []),
    listBlocks: vi.fn(async () => []),
    acceptTerms: vi.fn(async () => undefined),
    sendFriendRequest: vi.fn(async () => ({ friendship_id: requestId, status: 'pending' as const })),
    respondFriendRequest: vi.fn(async () => ({ friendship_id: requestId, status: 'accepted' as const, user_id: otherId })),
    cancelFriendRequest: vi.fn(async () => undefined),
    removeFriend: vi.fn(async () => undefined),
    blockUser: vi.fn(async () => undefined),
    unblockUser: vi.fn(async () => undefined),
    ...overrides,
  };
}

const signAvatars = vi.fn(async (paths: Array<string | null | undefined>) => new Map(
  paths.filter((path): path is string => Boolean(path)).map((path) => [path, `https://signed/${path}`]),
));

function app(repo: SocialRepository, options: { communityEnabled?: boolean; rateLimitDisabled?: boolean } = {}) {
  return buildApp({
    authTokenVerifier: verify,
    communityEnabled: options.communityEnabled ?? true,
    rateLimit: { disabled: options.rateLimitDisabled ?? true },
    communitySocialService: createCommunitySocialService(repo, signAvatars),
  });
}

const ROUTES: Array<[string, string]> = [
  ['GET', '/v1/community/me'],
  ['POST', '/v1/community/terms'],
  ['GET', '/v1/users/search?q=bra'],
  ['GET', `/v1/users/${otherId}`],
  ['GET', '/v1/friends'],
  ['GET', '/v1/friend-requests'],
  ['POST', '/v1/friend-requests'],
  ['POST', `/v1/friend-requests/${requestId}/accept`],
  ['POST', `/v1/friend-requests/${requestId}/decline`],
  ['DELETE', `/v1/friend-requests/${requestId}`],
  ['DELETE', `/v1/friends/${otherId}`],
  ['GET', '/v1/blocks'],
  ['POST', '/v1/blocks'],
  ['DELETE', `/v1/blocks/${otherId}`],
];

type Method = 'GET' | 'POST' | 'DELETE';

describe('community social API', () => {
  it.each(ROUTES)('requires auth for %s %s', async (method, url) => {
    const repo = repository();
    const server = app(repo);
    const response = await server.inject({ method: method as Method, url });
    expect(response.statusCode).toBe(401);
    await server.close();
  });

  it.each(ROUTES)('is hidden behind the kill switch: %s %s', async (method, url) => {
    const repo = repository();
    const server = app(repo, { communityEnabled: false });
    const response = await server.inject({ method: method as Method, url, headers });
    expect(response.statusCode).toBe(404);
    expect(repo.getCommunityState).not.toHaveBeenCalled();
    await server.close();
  });

  it('reports guideline state and requires the current version to accept', async () => {
    const repo = repository({
      getCommunityState: vi.fn(async () => ({ terms_version: 'old', accepted_at: null, suspended_until: null })),
    });
    const server = app(repo);

    const state = await server.inject({ method: 'GET', url: '/v1/community/me', headers });
    expect(state.json().community).toEqual({
      terms_accepted: false,
      terms_version: 'old',
      current_terms_version: COMMUNITY_TERMS_VERSION,
      suspended_until: null,
    });

    const wrong = await server.inject({ method: 'POST', url: '/v1/community/terms', headers, payload: { version: 'old' } });
    expect(wrong.statusCode).toBe(400);
    expect(repo.acceptTerms).not.toHaveBeenCalled();

    const accepted = await server.inject({ method: 'POST', url: '/v1/community/terms', headers, payload: { version: COMMUNITY_TERMS_VERSION } });
    expect(accepted.statusCode).toBe(200);
    expect(repo.acceptTerms).toHaveBeenCalledWith(me.id, COMMUNITY_TERMS_VERSION);
    await server.close();
  });

  it('validates search input and maps relationships with signed avatars', async () => {
    const repo = repository({
      searchUsers: vi.fn(async () => [
        { id: otherId, username: 'bravo', avatar_path: `${otherId}/a.png`, friendship_id: requestId, friendship_status: 'pending' as const, requester_id: me.id, message_access: 'request' as const, mutual_friend_count: 2 },
      ]),
    });
    const server = app(repo);

    for (const q of ['ab', 'a%b', '']) {
      const invalid = await server.inject({ method: 'GET', url: `/v1/users/search?q=${encodeURIComponent(q)}`, headers });
      expect(invalid.statusCode).toBe(400);
    }

    const response = await server.inject({ method: 'GET', url: '/v1/users/search?q=BRA', headers });
    expect(response.statusCode).toBe(200);
    expect(repo.searchUsers).toHaveBeenCalledWith(me.id, 'bra', 20);
    expect(response.json().users).toEqual([{
      id: otherId,
      username: 'bravo',
      avatar_url: `https://signed/${otherId}/a.png`,
      relationship: 'outgoing_pending',
      friendship_id: requestId,
      can_message: true,
      mutual_friend_count: 2,
    }]);
    await server.close();
  });

  it('rate limits search at 30 requests per minute', async () => {
    const server = app(repository(), { rateLimitDisabled: false });
    for (let index = 0; index < 30; index += 1) {
      expect((await server.inject({ method: 'GET', url: '/v1/users/search?q=bra', headers })).statusCode).toBe(200);
    }
    const limited = await server.inject({ method: 'GET', url: '/v1/users/search?q=bra', headers });
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('RATE_LIMITED');
    await server.close();
  });

  it('returns 404 for users who blocked me and never leaks rows', async () => {
    const server = app(repository({ getUserProfile: vi.fn(async () => null) }));
    const response = await server.inject({ method: 'GET', url: `/v1/users/${otherId}`, headers });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('USER_NOT_FOUND');
    await server.close();
  });

  it('rejects malformed ids before touching the database', async () => {
    const repo = repository();
    const server = app(repo);
    expect((await server.inject({ method: 'GET', url: '/v1/users/not-a-uuid', headers })).statusCode).toBe(400);
    expect((await server.inject({ method: 'POST', url: '/v1/friend-requests/123/accept', headers })).statusCode).toBe(400);
    expect(repo.getUserProfile).not.toHaveBeenCalled();
    expect(repo.respondFriendRequest).not.toHaveBeenCalled();
    await server.close();
  });

  it('sends a friend request by username and returns the user', async () => {
    const repo = repository();
    const server = app(repo);
    const response = await server.inject({ method: 'POST', url: '/v1/friend-requests', headers, payload: { username: 'Bravo' } });
    expect(response.statusCode).toBe(201);
    expect(repo.findUserIdsByUsername).toHaveBeenCalledWith(me.id, 'bravo');
    expect(repo.sendFriendRequest).toHaveBeenCalledWith(me.id, otherId);
    expect(response.json().friend_request).toEqual({
      id: requestId,
      status: 'pending',
      user: { id: otherId, username: 'bravo', avatar_url: `https://signed/${otherId}/avatar.png` },
    });
    await server.close();
  });

  it('rejects ambiguous, unknown and mixed friend request input', async () => {
    const server = app(repository({ findUserIdsByUsername: vi.fn(async () => []) }));
    const unknown = await server.inject({ method: 'POST', url: '/v1/friend-requests', headers, payload: { username: 'nobody' } });
    expect(unknown.json().error.code).toBe('USER_NOT_FOUND');
    const mixed = await server.inject({ method: 'POST', url: '/v1/friend-requests', headers, payload: { username: 'bravo', user_id: otherId } });
    expect(mixed.statusCode).toBe(400);
    await server.close();

    const ambiguous = app(repository({ findUserIdsByUsername: vi.fn(async () => [otherId, requestId]) }));
    const response = await ambiguous.inject({ method: 'POST', url: '/v1/friend-requests', headers, payload: { username: 'bravo' } });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('USERNAME_AMBIGUOUS');
    await ambiguous.close();
  });

  it.each([
    ['23505', 409, 'FRIENDSHIP_CONFLICT'],
    ['P0002', 404, 'USER_NOT_FOUND'],
    ['GRTOS', 403, 'COMMUNITY_TERMS_REQUIRED'],
    ['GRSUS', 403, 'COMMUNITY_SUSPENDED'],
    ['GRRLM', 429, 'RATE_LIMITED'],
  ])('maps send request SQLSTATE %s to %i %s', async (code, status, appCode) => {
    const server = app(repository({ sendFriendRequest: vi.fn(async () => { throw { code, message: 'sql detail' }; }) }));
    const response = await server.inject({ method: 'POST', url: '/v1/friend-requests', headers, payload: { user_id: otherId } });
    expect(response.statusCode).toBe(status);
    expect(response.json().error.code).toBe(appCode);
    expect(response.body).not.toContain('sql detail');
    await server.close();
  });

  it('accepts, declines, cancels and unfriends', async () => {
    const repo = repository();
    const server = app(repo);

    const accepted = await server.inject({ method: 'POST', url: `/v1/friend-requests/${requestId}/accept`, headers });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json().friend.id).toBe(otherId);
    expect(repo.respondFriendRequest).toHaveBeenCalledWith(me.id, requestId, true);

    expect((await server.inject({ method: 'POST', url: `/v1/friend-requests/${requestId}/decline`, headers })).statusCode).toBe(204);
    expect(repo.respondFriendRequest).toHaveBeenCalledWith(me.id, requestId, false);
    expect((await server.inject({ method: 'DELETE', url: `/v1/friend-requests/${requestId}`, headers })).statusCode).toBe(204);
    expect(repo.cancelFriendRequest).toHaveBeenCalledWith(me.id, requestId);
    expect((await server.inject({ method: 'DELETE', url: `/v1/friends/${otherId}`, headers })).statusCode).toBe(204);
    expect(repo.removeFriend).toHaveBeenCalledWith(me.id, otherId);
    await server.close();
  });

  it('maps a missing friend request to FRIEND_REQUEST_NOT_FOUND', async () => {
    const server = app(repository({ respondFriendRequest: vi.fn(async () => { throw { code: 'P0002' }; }) }));
    const response = await server.inject({ method: 'POST', url: `/v1/friend-requests/${requestId}/accept`, headers });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('FRIEND_REQUEST_NOT_FOUND');
    await server.close();
  });

  it('splits friend requests into incoming and outgoing', async () => {
    const server = app(repository({
      listFriendRequests: vi.fn(async () => [
        { id: otherId, username: 'bravo', avatar_path: null, friendship_id: requestId, direction: 'incoming' as const, created_at: 't1' },
        { id: requestId, username: 'charlie', avatar_path: null, friendship_id: otherId, direction: 'outgoing' as const, created_at: 't2' },
      ]),
    }));
    const response = await server.inject({ method: 'GET', url: '/v1/friend-requests', headers });
    expect(response.json()).toEqual({
      incoming: [{ id: requestId, created_at: 't1', user: { id: otherId, username: 'bravo', avatar_url: null } }],
      outgoing: [{ id: otherId, created_at: 't2', user: { id: requestId, username: 'charlie', avatar_url: null } }],
    });
    await server.close();
  });

  it('blocks and unblocks users', async () => {
    const repo = repository();
    const server = app(repo);
    const blocked = await server.inject({ method: 'POST', url: '/v1/blocks', headers, payload: { user_id: otherId } });
    expect(blocked.statusCode).toBe(201);
    expect(blocked.json()).toEqual({ block: { user_id: otherId } });
    expect(repo.blockUser).toHaveBeenCalledWith(me.id, otherId);
    expect((await server.inject({ method: 'POST', url: '/v1/blocks', headers, payload: { user_id: otherId, extra: 1 } })).statusCode).toBe(400);
    expect((await server.inject({ method: 'DELETE', url: `/v1/blocks/${otherId}`, headers })).statusCode).toBe(204);
    expect(repo.unblockUser).toHaveBeenCalledWith(me.id, otherId);
    await server.close();
  });

  it('derives relationships from the friendship row', () => {
    expect(relationshipFor(me.id, { friendship_status: null, requester_id: null })).toBe('none');
    expect(relationshipFor(me.id, { friendship_status: 'accepted', requester_id: otherId })).toBe('friends');
    expect(relationshipFor(me.id, { friendship_status: 'pending', requester_id: me.id })).toBe('outgoing_pending');
    expect(relationshipFor(me.id, { friendship_status: 'pending', requester_id: otherId })).toBe('incoming_pending');
  });
});
