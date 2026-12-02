import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { AppError } from '../../errors/appError.js';
import {
  createUsernameLoginService, usernameLoginInputSchema, type UsernameLoginService,
} from '../../modules/usernameLogin/usernameLoginService.js';

// Single-instance defence. A shared edge limit is a deployment prerequisite
// before adding replicas. Never trust client-supplied forwarding headers.
//
// Behind Railway every request arrives from an internal proxy address, so request.ip is the
// same for all users and the per-IP bucket was shared by everyone. Railway's edge overwrites
// X-Real-IP with the real client address on every public request (client copies are
// replaced, not appended), so CLIENT_IP_HEADER=x-real-ip gives a per-client bucket. Railway
// advises against position-based trustProxy/X-Forwarded-For parsing, hence no trustProxy.
// Anything that is not exactly one valid IP falls back to the socket address.
export function resolveClientIp(request: Pick<FastifyRequest, 'headers' | 'ip'>, header?: string) {
  if (!header) return request.ip;
  const value = request.headers[header.toLowerCase()];
  if (typeof value !== 'string') return request.ip;
  const candidate = value.trim();
  return isIP(candidate) ? candidate : request.ip;
}
export function createUsernameLoginLimiter(now = Date.now) {
  const buckets = new Map<string, { count: number; until: number }>();
  const windowMs = 5 * 60 * 1000;
  return (ip: string, username: string) => {
    const time = now();
    for (const [key, bucket] of buckets) if (bucket.until <= time) buckets.delete(key);
    const keys = [
      { key: `ip:${ip}`, limit: 60 },
      { key: `name:${createHash('sha256').update(username).digest('hex')}`, limit: 5 },
    ];
    if (buckets.size + keys.filter(k => !buckets.has(k.key)).length > 2000
      || keys.some(k => (buckets.get(k.key)?.count ?? 0) >= k.limit)) {
      throw new AppError(429, 'UNAUTHORIZED', 'Too many login attempts. Please try again later.');
    }
    for (const { key } of keys) {
      const bucket = buckets.get(key) ?? { count: 0, until: time + windowMs };
      bucket.count++; buckets.set(key, bucket);
    }
  };
}

export const usernameLoginRoutes: FastifyPluginAsync<{
  enabled: boolean; service?: UsernameLoginService; clientIpHeader?: string;
}> = async (app, options) => {
  if (!options.enabled) return;
  let service: UsernameLoginService | undefined = options.service;
  const limit = createUsernameLoginLimiter();
  app.post('/auth/username-login', { bodyLimit: 4096 }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const input = usernameLoginInputSchema.parse(request.body);
    limit(resolveClientIp(request, options.clientIpHeader), input.username);
    service ??= createUsernameLoginService();
    return service.login(input);
  });
};
