import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier, AuthUser } from '../src/auth/types.js';
import { AppError } from '../src/errors/appError.js';
import {
  createRegistrationService,
  type RegistrationService,
} from '../src/modules/registration/registrationService.js';
import {
  createRegistrationRepository,
  type RegistrationRepository,
} from '../src/modules/registration/registrationRepository.js';

const validUser: AuthUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'Grower@Example.com',
  role: 'authenticated',
};

const completedProfile = {
  id: validUser.id,
  username: 'grower',
  grow_points: 0,
  role: 'user',
  created_at: '2026-07-06T10:00:00.000Z',
  updated_at: '2026-07-06T10:00:00.000Z',
};

const authTokenVerifier: AuthTokenVerifier = async (token) => {
  if (token !== 'valid-token') {
    return null;
  }

  return validUser;
};

function buildTestApp(
  registrationService: RegistrationService,
  verifier: AuthTokenVerifier = authTokenVerifier,
) {
  return buildApp({
    authTokenVerifier: verifier,
    registrationService,
  });
}

function createMockRepository(
  overrides: Partial<RegistrationRepository> = {},
): RegistrationRepository {
  return {
    assertAvailable: vi.fn(async () => undefined),
    complete: vi.fn(async () => completedProfile),
    ...overrides,
  };
}

describe('POST /v1/auth/registration/complete', () => {
  it('returns 401 when auth is missing', async () => {
    const repository = createMockRepository();
    const app = buildTestApp(createRegistrationService(repository));

    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/registration/complete',
      payload: {
        username: 'grower',
      },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('UNAUTHORIZED');
    expect(repository.complete).not.toHaveBeenCalled();

    await app.close();
  });

  it('returns a registration-state error when auth email is missing', async () => {
    const repository = createMockRepository();
    const verifier: AuthTokenVerifier = async () => ({
      ...validUser,
      email: null,
    });
    const app = buildTestApp(createRegistrationService(repository), verifier);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/registration/complete',
      headers: {
        authorization: 'Bearer valid-token',
      },
      payload: {
        username: 'grower',
      },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('AUTH_EMAIL_MISSING');
    expect(repository.complete).not.toHaveBeenCalled();

    await app.close();
  });

  it('returns 400 for invalid username', async () => {
    const repository = createMockRepository();
    const app = buildTestApp(createRegistrationService(repository));

    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/registration/complete',
      headers: {
        authorization: 'Bearer valid-token',
      },
      payload: {
        username: 'no spaces',
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
    expect(repository.complete).not.toHaveBeenCalled();

    await app.close();
  });

  it('returns 400 when an unknown request field is provided', async () => {
    const repository = createMockRepository();
    const app = buildTestApp(createRegistrationService(repository));

    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/registration/complete',
      headers: {
        authorization: 'Bearer valid-token',
      },
      payload: {
        username: 'grower',
        recovery_email: 'attacker@example.com',
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
    expect(repository.complete).not.toHaveBeenCalled();

    await app.close();
  });

  it('uses only auth user id and auth email for ownership and recovery email', async () => {
    const repository = createMockRepository();
    const app = buildTestApp(createRegistrationService(repository));

    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/registration/complete?userId=other-user',
      headers: {
        authorization: 'Bearer valid-token',
      },
      payload: {
        username: 'Grower',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(repository.complete).toHaveBeenCalledWith({
      userId: validUser.id,
      username: 'grower',
      recoveryEmail: 'grower@example.com',
    });
    expect(repository.complete).not.toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'other-user' }),
    );
    expect(response.json()).toEqual({
      status: 'completed',
      profile: completedProfile,
    });
    expect(response.json().profile).not.toHaveProperty('recovery_email');
    expect(response.json().profile).not.toHaveProperty('user_id');
    expect(response.json().profile).not.toHaveProperty('display_name');
    expect(response.json().profile).not.toHaveProperty('name');
    expect(response.json().profile).not.toHaveProperty('avatar_url');
    expect(response.json().profile).not.toHaveProperty('bio');

    await app.close();
  });

  it.each([
    ['USERNAME_TAKEN', new AppError(409, 'USERNAME_TAKEN', 'Username is already taken.')],
    ['EMAIL_TAKEN', new AppError(409, 'EMAIL_TAKEN', 'Recovery email is already taken.')],
    [
      'PROFILE_STATE_CONFLICT',
      new AppError(409, 'PROFILE_STATE_CONFLICT', 'Profile state cannot be completed.'),
    ],
  ])('propagates %s from the completion service', async (code, error) => {
    const service: RegistrationService = {
      checkAvailability: vi.fn(),
      completeRegistration: vi.fn(async () => {
        throw error;
      }),
    };
    const app = buildTestApp(service);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/registration/complete',
      headers: {
        authorization: 'Bearer valid-token',
      },
      payload: {
        username: 'grower',
      },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe(code);

    await app.close();
  });
});

describe('POST /v1/auth/registration/check', () => {
  function check(app: ReturnType<typeof buildApp>, payload: unknown, ip = '203.0.113.1') {
    return app.inject({
      method: 'POST',
      url: '/v1/auth/registration/check',
      headers: { 'x-real-ip': ip },
      payload: payload as object,
    });
  }

  it('works without auth and normalizes the input', async () => {
    const repository = createMockRepository();
    const app = buildTestApp(createRegistrationService(repository));

    const response = await check(app, { username: ' Grow.er ', email: ' Grower@Example.com ' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'available' });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(repository.assertAvailable).toHaveBeenCalledWith({
      username: 'grow.er',
      recoveryEmail: 'grower@example.com',
    });

    await app.close();
  });

  it.each([
    { username: 'gr', email: 'grower@example.com' },
    { username: 'grower', email: 'no-email' },
    { username: 'grower', email: 'grower@example.com', code: 'ABC123' },
  ])('returns 400 for invalid input %j', async (payload) => {
    const repository = createMockRepository();
    const app = buildTestApp(createRegistrationService(repository));

    const response = await check(app, payload);

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
    expect(repository.assertAvailable).not.toHaveBeenCalled();

    await app.close();
  });

  it('reports a taken username', async () => {
    const app = buildTestApp(createRegistrationService(createMockRepository({
      assertAvailable: vi.fn(async () => {
        throw new AppError(409, 'USERNAME_TAKEN', 'Username is already taken.');
      }),
    })));

    const response = await check(app, { username: 'grower', email: 'grower@example.com' });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('USERNAME_TAKEN');

    await app.close();
  });

  it('limits requests per client IP', async () => {
    const app = buildApp({
      authTokenVerifier,
      clientIpHeader: 'x-real-ip',
      registrationService: createRegistrationService(createMockRepository()),
    });
    const payload = { username: 'grower', email: 'grower@example.com' };

    for (let index = 0; index < 60; index += 1) {
      expect((await check(app, payload)).statusCode).toBe(200);
    }

    const limited = await check(app, payload);
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('RATE_LIMITED');
    expect((await check(app, payload, '203.0.113.2')).statusCode).toBe(200);

    await app.close();
  });
});

describe('Registration repository timestamp mapping', () => {
  function createRepositoryWithInsertedProfile(profileRow: {
    created_at: string | Date | null;
    updated_at: string | Date | null;
  }) {
    const rows = [
      { rows: [] },
      { rows: [] },
      { rows: [] },
      {
        rows: [{
          id: validUser.id,
          username: 'grower',
          grow_points: 0,
          role: 'user',
          recovery_email: 'grower@example.com',
          created_at: profileRow.created_at,
          updated_at: profileRow.updated_at,
        }],
      },
    ];
    const tx = {
      execute: vi.fn(async () => rows.shift() ?? { rows: [] }),
    };
    const db = {
      transaction: vi.fn(async (callback) => callback(tx)),
    };

    return createRegistrationRepository(db as never);
  }

  it('normalizes Date timestamps from raw persistence rows to ISO strings', async () => {
    const repository = createRepositoryWithInsertedProfile({
      created_at: new Date('2026-07-06T10:00:00.000Z'),
      updated_at: new Date('2026-07-06T11:00:00.000Z'),
    });

    await expect(repository.complete({
      userId: validUser.id,
      username: 'grower',
      recoveryEmail: 'grower@example.com',
    })).resolves.toMatchObject({
      created_at: '2026-07-06T10:00:00.000Z',
      updated_at: '2026-07-06T11:00:00.000Z',
    });
  });

  it('keeps null timestamps from raw persistence rows as null', async () => {
    const repository = createRepositoryWithInsertedProfile({
      created_at: null,
      updated_at: null,
    });

    await expect(repository.complete({
      userId: validUser.id,
      username: 'grower',
      recoveryEmail: 'grower@example.com',
    })).resolves.toMatchObject({
      created_at: null,
      updated_at: null,
    });
  });

  it('keeps string timestamps from raw persistence rows unchanged', async () => {
    const repository = createRepositoryWithInsertedProfile({
      created_at: '2026-07-06T10:00:00.000Z',
      updated_at: '2026-07-06T11:00:00.000Z',
    });

    await expect(repository.complete({
      userId: validUser.id,
      username: 'grower',
      recoveryEmail: 'grower@example.com',
    })).resolves.toMatchObject({
      created_at: '2026-07-06T10:00:00.000Z',
      updated_at: '2026-07-06T11:00:00.000Z',
    });
  });
});
