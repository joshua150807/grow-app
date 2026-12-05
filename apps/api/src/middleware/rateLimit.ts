import fp from 'fastify-plugin';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppError } from '../errors/appError.js';

export type RateLimitRule = {
  /** Bucket name, e.g. 'users.search'. Each rule counts separately per user. */
  name: string;
  /** Maximum number of requests per window. */
  max: number;
  /** Window length in milliseconds. */
  windowMs: number;
};

export type RateLimitPluginOptions = {
  now?: () => number;
  /** Upper bound for tracked buckets before expired entries are swept. */
  maxEntries?: number;
  disabled?: boolean;
};

type Bucket = {
  count: number;
  resetAt: number;
};

export type RateLimitStore = {
  hit: (key: string, rule: RateLimitRule) => { allowed: boolean; retryAfterMs: number; remaining: number };
  size: () => number;
};

export function createRateLimitStore({ now = Date.now, maxEntries = 50_000 }: RateLimitPluginOptions = {}): RateLimitStore {
  const buckets = new Map<string, Bucket>();

  function sweep(current: number) {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= current) buckets.delete(key);
    }
  }

  return {
    hit(key, rule) {
      const current = now();
      let bucket = buckets.get(key);

      if (!bucket || bucket.resetAt <= current) {
        if (!bucket && buckets.size >= maxEntries) sweep(current);
        bucket = { count: 0, resetAt: current + rule.windowMs };
        buckets.set(key, bucket);
      }

      if (bucket.count >= rule.max) {
        return { allowed: false, retryAfterMs: Math.max(0, bucket.resetAt - current), remaining: 0 };
      }

      bucket.count += 1;
      return { allowed: true, retryAfterMs: 0, remaining: rule.max - bucket.count };
    },
    size: () => buckets.size,
  };
}

/**
 * Per-user fixed-window rate limiting. Use as a preHandler AFTER app.requireAuth:
 * `{ preHandler: [app.requireAuth, app.rateLimit({ name, max, windowMs })] }`.
 * In-memory and per instance: the database caps inside the RPCs are the hard backstop.
 */
export const rateLimitPlugin = fp<RateLimitPluginOptions>(async (app, options) => {
  const store = createRateLimitStore(options);
  const disabled = options.disabled === true;

  app.decorate('rateLimit', (rule: RateLimitRule) => {
    if (!Number.isInteger(rule.max) || rule.max < 1 || !Number.isInteger(rule.windowMs) || rule.windowMs < 1) {
      throw new Error(`Invalid rate limit rule "${rule.name}".`);
    }

    return async (request: FastifyRequest, reply: FastifyReply) => {
      if (disabled) return;

      const userId = request.auth?.user?.id;
      if (!userId) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
      }

      const result = store.hit(`${rule.name}:${userId}`, rule);
      if (!result.allowed) {
        const retryAfterSeconds = Math.max(1, Math.ceil(result.retryAfterMs / 1000));
        reply.header('retry-after', String(retryAfterSeconds));
        throw new AppError(429, 'RATE_LIMITED', 'Too many requests. Please try again later.', {
          retry_after_seconds: retryAfterSeconds,
        });
      }
    };
  });
});

declare module 'fastify' {
  interface FastifyInstance {
    rateLimit: (rule: RateLimitRule) => (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}
