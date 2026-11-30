import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { requireAdminOrCeoFromProfile } from '../src/auth/permissions.js';
import { createProfileRoleLookup } from '../src/auth/profileRoleRepository.js';
import { loadConfig } from '../src/config/index.js';
import { AppError } from '../src/errors/appError.js';
import { decodeCursor, decodeOptionalCursor, encodeCursor } from '../src/modules/community/cursor.js';
import { COMMUNITY_SQLSTATE, mapCommunityDbError } from '../src/modules/community/communityErrors.js';
import {
  clientMessageIdSchema,
  escapeLikePattern,
  usernameQuerySchema,
} from '../src/modules/community/communitySchemas.js';

const user = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'admin' };
const messageId = '33333333-3333-4333-8333-333333333333';

describe('community cursor', () => {
  it('round-trips postgres timestamptz text with microseconds', () => {
    const cursor = { t: '2026-12-01 10:15:30.123456+00', id: messageId };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it.each([
    'not-base64!!',
    Buffer.from('{"t":"yesterday","id":"x"}').toString('base64url'),
    Buffer.from(JSON.stringify({ t: '2026-12-01 10:15:30+00', id: messageId, extra: 1 })).toString('base64url'),
    Buffer.from('not json').toString('base64url'),
    'a'.repeat(300),
  ])('rejects a tampered cursor %#', (value) => {
    expect(() => decodeCursor(value)).toThrowError(expect.objectContaining({ statusCode: 400, code: 'INVALID_CURSOR' }));
  });

  it('treats an empty optional cursor as absent', () => {
    expect(decodeOptionalCursor(undefined)).toBeNull();
    expect(decodeOptionalCursor('')).toBeNull();
  });
});

describe('community database error mapping', () => {
  it.each([
    [COMMUNITY_SQLSTATE.NOT_FRIENDS, 403, 'NOT_FRIENDS'],
    [COMMUNITY_SQLSTATE.BLOCKED, 403, 'USER_BLOCKED'],
    [COMMUNITY_SQLSTATE.MEMBER_LIMIT, 409, 'GROUP_MEMBER_LIMIT'],
    [COMMUNITY_SQLSTATE.FORBIDDEN, 403, 'CONVERSATION_FORBIDDEN'],
    [COMMUNITY_SQLSTATE.RATE_LIMITED, 429, 'RATE_LIMITED'],
    [COMMUNITY_SQLSTATE.TERMS_REQUIRED, 403, 'COMMUNITY_TERMS_REQUIRED'],
    [COMMUNITY_SQLSTATE.SUSPENDED, 403, 'COMMUNITY_SUSPENDED'],
    [COMMUNITY_SQLSTATE.VIDEO_UNAVAILABLE, 404, 'VIDEO_NOT_FOUND'],
    ['22023', 400, 'BAD_REQUEST'],
    ['22P02', 400, 'BAD_REQUEST'],
    ['23514', 400, 'BAD_REQUEST'],
  ])('maps %s to %i %s', (sqlState, status, code) => {
    const mapped = mapCommunityDbError({ code: sqlState, message: 'raise from sql' });
    expect(mapped).toBeInstanceOf(AppError);
    expect(mapped).toMatchObject({ statusCode: status, code });
  });

  it('uses the context codes for not found and conflicts', () => {
    const context = {
      notFound: { code: 'USER_NOT_FOUND' as const, message: 'User not found.' },
      conflict: { code: 'FRIENDSHIP_CONFLICT' as const, message: 'Already exists.' },
    };
    expect(mapCommunityDbError({ code: 'P0002' }, context)).toMatchObject({ statusCode: 404, code: 'USER_NOT_FOUND' });
    expect(mapCommunityDbError({ code: '23505' }, context)).toMatchObject({ statusCode: 409, code: 'FRIENDSHIP_CONFLICT' });
    expect(mapCommunityDbError({ code: '40001' }, context)).toMatchObject({ statusCode: 409, code: 'FRIENDSHIP_CONFLICT' });
  });

  it('passes unknown errors through unchanged so they become a controlled 500', () => {
    const unknown = { code: 'XX000', message: 'internal relation leaked' };
    expect(mapCommunityDbError(unknown)).toBe(unknown);
    const appError = new AppError(400, 'BAD_REQUEST', 'x');
    expect(mapCommunityDbError(appError)).toBe(appError);
  });
});

describe('community schemas', () => {
  it('normalizes usernames and accepts legacy dots', () => {
    expect(usernameQuerySchema.parse('  Max.Power_1 ')).toBe('max.power_1');
    expect(usernameQuerySchema.safeParse('ab').success).toBe(false);
    expect(usernameQuerySchema.safeParse('a%b').success).toBe(false);
    expect(usernameQuerySchema.safeParse('a'.repeat(31)).success).toBe(false);
  });

  it('escapes LIKE wildcards including underscore', () => {
    expect(escapeLikePattern('max_1%\\')).toBe('max\\_1\\%\\\\');
  });

  it('accepts uuid and fallback client message ids but rejects junk', () => {
    expect(clientMessageIdSchema.safeParse('1f0e7c56-3b9e-4c7a-9a55-1df5f7a9c0b1').success).toBe(true);
    expect(clientMessageIdSchema.safeParse('cm-lq2x-1-abc-def-ghi').success).toBe(true);
    expect(clientMessageIdSchema.safeParse('short').success).toBe(false);
    expect(clientMessageIdSchema.safeParse('has spaces in it').success).toBe(false);
  });
});

describe('profile based admin check', () => {
  it('allows admin and ceo roles from public.profiles', async () => {
    await expect(requireAdminOrCeoFromProfile(user, async () => 'admin')).resolves.toBeUndefined();
    await expect(requireAdminOrCeoFromProfile(user, async () => 'ceo')).resolves.toBeUndefined();
  });

  it('rejects a JWT admin claim when the profile role is user or missing', async () => {
    await expect(requireAdminOrCeoFromProfile(user, async () => 'user')).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    await expect(requireAdminOrCeoFromProfile(user, async () => null)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('reads the role with a parameterized query', async () => {
    const query = vi.fn(async () => ({ rows: [{ role: 'ceo' }] }));
    const lookup = createProfileRoleLookup({ query } as never);
    await expect(lookup(user.id)).resolves.toBe('ceo');
    expect(query).toHaveBeenCalledWith('select role from public.profiles where id = $1', [user.id]);
  });
});

describe('community kill switch', () => {
  const verify: AuthTokenVerifier = async (token) => token === 'user' ? user : null;

  function appWithGatedRoute(communityEnabled: boolean) {
    const server = buildApp({ authTokenVerifier: verify, communityEnabled });
    server.register(async (instance) => {
      instance.get('/v1/test-community', { preHandler: [instance.requireCommunity, instance.requireAuth] }, async () => ({ ok: true }));
    });
    return server;
  }

  it('answers 404 NOT_FOUND when disabled, even without auth', async () => {
    const server = appWithGatedRoute(false);
    const response = await server.inject({ method: 'GET', url: '/v1/test-community', headers: { authorization: 'Bearer user' } });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('NOT_FOUND');
    await server.close();
  });

  it('lets requests through when enabled', async () => {
    const server = appWithGatedRoute(true);
    const response = await server.inject({ method: 'GET', url: '/v1/test-community', headers: { authorization: 'Bearer user' } });
    expect(response.statusCode).toBe(200);
    await server.close();
  });

  it('defaults COMMUNITY_ENABLED to false and parses true', () => {
    expect(loadConfig({}).COMMUNITY_ENABLED).toBe(false);
    expect(loadConfig({ COMMUNITY_ENABLED: 'true' }).COMMUNITY_ENABLED).toBe(true);
    expect(() => loadConfig({ COMMUNITY_ENABLED: 'yes' })).toThrow();
  });
});
