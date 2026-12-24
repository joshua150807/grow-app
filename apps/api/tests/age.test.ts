import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { ageOn, createAgeService, parseCalendarDate, todayInBerlin, type AgeRepository } from '../src/modules/age/ageService.js';

const user = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const verify: AuthTokenVerifier = async (token) => token === 'user' ? user : null;
const headers = { authorization: 'Bearer user' };
const now = () => new Date('2026-12-24T10:00:00Z');

function memoryRepository(initial: string | null = null): AgeRepository & { stored: string | null } {
  const repository = {
    stored: initial,
    getBirthDate: vi.fn(async () => repository.stored),
    insertDeclaration: vi.fn(async (_userId: string, birthDate: string) => {
      if (repository.stored) return false;
      repository.stored = birthDate;
      return true;
    }),
    applyTeenDefaults: vi.fn(async () => undefined),
  };
  return repository;
}

function app(repository: AgeRepository, enabled = true) {
  return buildApp({ authTokenVerifier: verify, ageDeclarationEnabled: enabled, ageService: createAgeService(repository, now) });
}

describe('age helpers', () => {
  it('computes full years, birthday counts from the day itself', () => {
    expect(ageOn('2010-12-24', '2026-12-24')).toBe(16);
    expect(ageOn('2010-12-25', '2026-12-24')).toBe(15);
    expect(ageOn('2008-02-29', '2026-02-28')).toBe(17);
    expect(ageOn('2008-02-29', '2026-03-01')).toBe(18);
  });

  it('rejects dates that do not exist', () => {
    expect(parseCalendarDate('2001-02-31')).toBeNull();
    expect(parseCalendarDate('2001-13-01')).toBeNull();
    expect(ageOn('2001-02-31', '2026-12-24')).toBeNull();
  });

  it('uses the Berlin calendar day', () => {
    expect(todayInBerlin(new Date('2026-12-24T23:30:00Z'))).toBe('2026-12-25');
  });
});

describe('/v1/me/age', () => {
  it('does not exist while the flag is off', async () => {
    const server = app(memoryRepository(), false);
    expect((await server.inject({ method: 'GET', url: '/v1/me/age', headers })).statusCode).toBe(404);
    await server.close();
  });

  it('requires auth', async () => {
    const server = app(memoryRepository());
    expect((await server.inject({ method: 'GET', url: '/v1/me/age' })).statusCode).toBe(401);
    expect((await server.inject({ method: 'PUT', url: '/v1/me/age', payload: { birthDate: '2000-01-01' } })).statusCode).toBe(401);
    await server.close();
  });

  it('reports an undeclared age', async () => {
    const server = app(memoryRepository());
    const response = await server.inject({ method: 'GET', url: '/v1/me/age', headers });
    expect(response.json()).toEqual({ age: { declared: false, age: null, meetsMinimumAge: false, isAdult: false, isTeen: false, teenProtectionLocked: false, minimumAge: 13 } });
    await server.close();
  });

  it('stores the birth date once and returns age flags', async () => {
    const repository = memoryRepository();
    const server = app(repository);
    const first = await server.inject({ method: 'PUT', url: '/v1/me/age', headers, payload: { birthDate: '2009-06-01', source: 'registration' } });
    expect(first.statusCode).toBe(200);
    expect(first.json().age).toEqual({ declared: true, age: 17, meetsMinimumAge: true, isAdult: false, isTeen: true, teenProtectionLocked: false, minimumAge: 13 });
    expect(repository.insertDeclaration).toHaveBeenCalledWith(user.id, '2009-06-01', 'registration');
    expect(repository.applyTeenDefaults).toHaveBeenCalledWith(user.id);

    const second = await server.inject({ method: 'PUT', url: '/v1/me/age', headers, payload: { birthDate: '1990-01-01' } });
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('AGE_ALREADY_DECLARED');
    expect(repository.stored).toBe('2009-06-01');
    await server.close();
  });

  it('teen accounts: 13-15 locked, 16-17 not, adults get no teen defaults', async () => {
    for (const [birthDate, isTeen, locked, defaults] of [
      ['2013-12-24', true, true, true],
      ['2010-12-25', true, true, true],
      ['2010-12-24', true, false, true],
      ['2008-12-24', false, false, false],
    ] as const) {
      const repository = memoryRepository();
      const status = await createAgeService(repository, now).declare(user, { birthDate });
      expect({ isTeen: status.isTeen, locked: status.teenProtectionLocked }).toEqual({ isTeen, locked });
      expect(repository.applyTeenDefaults).toHaveBeenCalledTimes(defaults ? 1 : 0);
    }
  });

  it('stores nothing below the minimum age of 13', async () => {
    const repository = memoryRepository();
    const server = app(repository);
    const response = await server.inject({ method: 'PUT', url: '/v1/me/age', headers, payload: { birthDate: '2013-12-25' } });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('AGE_BELOW_MINIMUM');
    expect(repository.insertDeclaration).not.toHaveBeenCalled();
    await server.close();
  });

  it.each([
    { birthDate: '2001-02-31' },
    { birthDate: '1890-01-01' },
    { birthDate: '2030-01-01' },
    { birthDate: '01.02.2001' },
    { birthDate: '2001-02-01', source: 'admin' },
    { birthDate: '2001-02-01', userId: user.id },
  ])('rejects invalid input %j', async (payload) => {
    const repository = memoryRepository();
    const server = app(repository);
    const response = await server.inject({ method: 'PUT', url: '/v1/me/age', headers, payload });
    expect(response.statusCode).toBe(400);
    expect(repository.insertDeclaration).not.toHaveBeenCalled();
    await server.close();
  });
});
