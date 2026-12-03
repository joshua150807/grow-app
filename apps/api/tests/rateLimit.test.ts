import { describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { createRateLimitStore } from '../src/middleware/rateLimit.js';

const userA = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const userB = { id: '22222222-2222-4222-8222-222222222222', email: null, role: 'authenticated' };
const verify: AuthTokenVerifier = async (token) => token === 'a' ? userA : token === 'b' ? userB : null;

function appWithLimitedRoute(clock: { now: number }, options: { disabled?: boolean } = {}): FastifyInstance {
  const server = buildApp({
    authTokenVerifier: verify,
    rateLimit: { now: () => clock.now, disabled: options.disabled },
  });
  server.register(async (instance) => {
    instance.get('/test/limited', {
      preHandler: [instance.requireAuth, instance.rateLimit({ name: 'test.limited', max: 2, windowMs: 60_000 })],
    }, async () => ({ ok: true }));
    instance.get('/test/other', {
      preHandler: [instance.requireAuth, instance.rateLimit({ name: 'test.other', max: 1, windowMs: 60_000 })],
    }, async () => ({ ok: true }));
  });
  return server;
}

describe('per-user rate limiting', () => {
  it('returns the standard error envelope with RATE_LIMITED, retry-after header and details', async () => {
    const clock = { now: 1_000_000 };
    const server = appWithLimitedRoute(clock);
    const headers = { authorization: 'Bearer a' };

    expect((await server.inject({ method: 'GET', url: '/test/limited', headers })).statusCode).toBe(200);
    expect((await server.inject({ method: 'GET', url: '/test/limited', headers })).statusCode).toBe(200);

    clock.now += 15_000;
    const limited = await server.inject({ method: 'GET', url: '/test/limited', headers });
    expect(limited.statusCode).toBe(429);
    expect(limited.headers['retry-after']).toBe('45');
    expect(limited.json()).toMatchObject({
      error: { code: 'RATE_LIMITED', details: { retry_after_seconds: 45 } },
    });
    expect(limited.json().error.requestId).toBeTruthy();
    await server.close();
  });

  it('keys buckets per user and per rule', async () => {
    const clock = { now: 0 };
    const server = appWithLimitedRoute(clock);

    await server.inject({ method: 'GET', url: '/test/other', headers: { authorization: 'Bearer a' } });
    expect((await server.inject({ method: 'GET', url: '/test/other', headers: { authorization: 'Bearer a' } })).statusCode).toBe(429);
    expect((await server.inject({ method: 'GET', url: '/test/other', headers: { authorization: 'Bearer b' } })).statusCode).toBe(200);
    expect((await server.inject({ method: 'GET', url: '/test/limited', headers: { authorization: 'Bearer a' } })).statusCode).toBe(200);
    await server.close();
  });

  it('resets after the window', async () => {
    const clock = { now: 0 };
    const server = appWithLimitedRoute(clock);
    const headers = { authorization: 'Bearer a' };

    await server.inject({ method: 'GET', url: '/test/other', headers });
    expect((await server.inject({ method: 'GET', url: '/test/other', headers })).statusCode).toBe(429);
    clock.now += 60_000;
    expect((await server.inject({ method: 'GET', url: '/test/other', headers })).statusCode).toBe(200);
    await server.close();
  });

  it('still requires auth before counting and can be disabled for tests', async () => {
    const clock = { now: 0 };
    const server = appWithLimitedRoute(clock);
    expect((await server.inject({ method: 'GET', url: '/test/limited' })).statusCode).toBe(401);
    await server.close();

    const disabled = appWithLimitedRoute(clock, { disabled: true });
    for (let index = 0; index < 5; index += 1) {
      expect((await disabled.inject({ method: 'GET', url: '/test/other', headers: { authorization: 'Bearer a' } })).statusCode).toBe(200);
    }
    await disabled.close();
  });

  it('sweeps expired buckets once the store reaches its size bound', () => {
    let now = 0;
    const store = createRateLimitStore({ now: () => now, maxEntries: 2 });
    const rule = { name: 'x', max: 1, windowMs: 10 };
    store.hit('a', rule);
    store.hit('b', rule);
    now = 20;
    store.hit('c', rule);
    expect(store.size()).toBe(1);
  });
});
