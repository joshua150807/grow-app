import { describe, expect, it } from 'vitest';

import { PG_POOL_TIMEOUTS } from './client.js';

// A request (e.g. saving a training) must never wait forever on a stalled connection or lock.
describe('Postgres pool timeouts', () => {
  it('limits connection and query waits client-side', () => {
    expect(PG_POOL_TIMEOUTS.connectionTimeoutMillis).toBeGreaterThan(0);
    expect(PG_POOL_TIMEOUTS.connectionTimeoutMillis).toBeLessThanOrEqual(15_000);
    expect(PG_POOL_TIMEOUTS.query_timeout).toBeGreaterThan(0);
    expect(PG_POOL_TIMEOUTS.query_timeout).toBeLessThanOrEqual(60_000);
    expect(PG_POOL_TIMEOUTS).not.toHaveProperty('statement_timeout');
  });
});
