import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { PeopleRepository, SuggestionRow } from '../src/modules/community/peopleRepository.js';
import { createPeopleService, timeZoneSchema } from '../src/modules/community/peopleService.js';
import type { PresenceRepository } from '../src/modules/community/presenceRepository.js';
import { createPresenceService } from '../src/modules/community/presenceService.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const other = '22222222-2222-4222-8222-222222222222';
const verify: AuthTokenVerifier = async (token) => token === 'me' ? me : null;
const headers = { authorization: 'Bearer me' };

const suggestion = (id: string, overrides: Partial<SuggestionRow> = {}): SuggestionRow => ({
  id, username: `user_${id.slice(0, 4)}`, avatar_path: `${id}/a.png`, reason: 'mutual_friends', mutual_count: 3, is_private: false, ...overrides,
});

function repository(overrides: Partial<PeopleRepository> = {}): PeopleRepository {
  return {
    listKnownSuggestions: vi.fn(async () => [suggestion(other)]),
    listRandomSuggestions: vi.fn(async () => [suggestion('33333333-3333-4333-8333-333333333333', { reason: 'nearby', mutual_count: 0 })]),
    dismiss: vi.fn(async () => undefined),
    isVisible: vi.fn(async () => true),
    listMutualFriends: vi.fn(async () => ({ count: 3, users: [{ id: other, username: 'kevin', avatar_path: null }] })),
    setTimeZone: vi.fn(async () => undefined),
    ...overrides,
  };
}

const signAvatars = async (paths: Array<string | null | undefined>) => new Map(
  paths.filter((path): path is string => Boolean(path)).map((path): [string, string] => [path, `https://signed/${path}`]),
);

function presenceRepository(): PresenceRepository {
  return {
    touch: vi.fn(async () => undefined),
    getSettings: vi.fn(async () => ({ show_activity: true, read_receipts: true, message_permission: 'everyone' as const, allow_suggestions: true })),
    updateSettings: vi.fn(async (_userId, input) => ({ show_activity: true, read_receipts: true, message_permission: 'everyone' as const, allow_suggestions: true, ...input })),
    getReadState: vi.fn(async () => null),
    visibleActivity: vi.fn(async () => new Map()),
  } as unknown as PresenceRepository;
}

function app(repo: PeopleRepository, presence = presenceRepository()) {
  return buildApp({
    authTokenVerifier: verify,
    communityEnabled: true,
    rateLimit: { disabled: true },
    peopleService: createPeopleService(repo, signAvatars),
    presenceService: createPresenceService(presence),
  });
}

describe('B9 people suggestions API', () => {
  it('lists known suggestions first, then random ones from the region', async () => {
    const repo = repository();
    const server = app(repo);
    const response = await server.inject({ method: 'GET', url: '/v1/community/people/suggestions', headers });
    expect(response.statusCode).toBe(200);
    expect(response.json().suggestions).toEqual([
      { user: { id: other, username: 'user_2222', avatar_url: `https://signed/${other}/a.png` }, reason: 'mutual_friends', mutual_count: 3, is_private: false },
      expect.objectContaining({ reason: 'nearby', mutual_count: 0 }),
    ]);
    expect(repo.listKnownSuggestions).toHaveBeenCalledWith(me.id, 30);
    expect(repo.listRandomSuggestions).toHaveBeenCalledWith(me.id, [other], 10);
    await server.close();
  });

  it('dismisses a suggestion and refuses invalid or hidden people', async () => {
    const repo = repository();
    const server = app(repo);
    expect((await server.inject({ method: 'POST', url: `/v1/community/people/suggestions/${other}/dismiss`, headers })).statusCode).toBe(204);
    expect(repo.dismiss).toHaveBeenCalledWith(me.id, other);
    expect((await server.inject({ method: 'POST', url: '/v1/community/people/suggestions/nope/dismiss', headers })).statusCode).toBe(400);
    expect((await server.inject({ method: 'POST', url: `/v1/community/people/suggestions/${me.id}/dismiss`, headers })).statusCode).toBe(404);
    await server.close();

    const hidden = app(repository({ isVisible: vi.fn(async () => false) }));
    const response = await hidden.inject({ method: 'GET', url: `/v1/users/${other}/mutual-friends`, headers });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('USER_NOT_FOUND');
    await hidden.close();
  });

  it('lists mutual friends and needs a login', async () => {
    const server = app(repository());
    const response = await server.inject({ method: 'GET', url: `/v1/users/${other}/mutual-friends`, headers });
    expect(response.json()).toEqual({ count: 3, users: [{ id: other, username: 'kevin', avatar_url: null }] });
    expect((await server.inject({ method: 'GET', url: '/v1/community/people/suggestions' })).statusCode).toBe(401);
    await server.close();
  });

  it('stores a valid device time zone from the heartbeat and ignores anything else', async () => {
    const repo = repository();
    const server = app(repo);
    expect((await server.inject({ method: 'POST', url: '/v1/community/presence', headers, payload: { time_zone: 'Europe/Berlin' } })).statusCode).toBe(204);
    expect(repo.setTimeZone).toHaveBeenCalledWith(me.id, 'Europe/Berlin');
    expect((await server.inject({ method: 'POST', url: '/v1/community/presence', headers, payload: { time_zone: "'; drop table x; --" } })).statusCode).toBe(204);
    expect((await server.inject({ method: 'POST', url: '/v1/community/presence', headers })).statusCode).toBe(204);
    expect(repo.setTimeZone).toHaveBeenCalledTimes(1);
    await server.close();

    const failing = app(repository({ setTimeZone: vi.fn(async () => { throw new Error('db'); }) }));
    expect((await failing.inject({ method: 'POST', url: '/v1/community/presence', headers, payload: { time_zone: 'Europe/Vienna' } })).statusCode).toBe(204);
    await failing.close();
  });

  it('accepts IANA zone names only', () => {
    for (const zone of ['Europe/Berlin', 'America/Argentina/Buenos_Aires', 'Etc/GMT+1', 'UTC']) expect(timeZoneSchema.safeParse(zone).success).toBe(true);
    for (const zone of ['', '/Berlin', 'Europe//Berlin', 'a'.repeat(65), 'Europe/Ber lin']) expect(timeZoneSchema.safeParse(zone).success).toBe(false);
  });

  it('saves "Mich anderen vorschlagen"', async () => {
    const presence = presenceRepository();
    const server = app(repository(), presence);
    const response = await server.inject({ method: 'PATCH', url: '/v1/community/settings', headers, payload: { allow_suggestions: false } });
    expect(response.json().settings.allow_suggestions).toBe(false);
    expect(presence.updateSettings).toHaveBeenCalledWith(me.id, { allow_suggestions: false });
    await server.close();
  });
});
