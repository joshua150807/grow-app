import type { FastifyPluginAsync } from 'fastify';
import { AppError } from '../../errors/appError.js';
import { createRateLimitStore } from '../../middleware/rateLimit.js';
import {
  createRegistrationService,
  type RegistrationService,
} from '../../modules/registration/registrationService.js';
import { resolveClientIp } from './usernameLogin.js';

export type AuthRoutesOptions = {
  registrationService?: RegistrationService;
  clientIpHeader?: string;
};

// The check is public (there is no account yet), so it is limited per client IP: it must not
// become a fast way to find out which usernames and emails exist.
const REGISTRATION_CHECK_LIMIT = { name: 'registration.check', max: 60, windowMs: 5 * 60 * 1000 };

export const authRoutes: FastifyPluginAsync<AuthRoutesOptions> = async (
  app,
  options,
) => {
  let service = options.registrationService;
  const checkLimits = createRateLimitStore();

  function getService(): RegistrationService {
    service ??= createRegistrationService();
    return service;
  }

  app.post('/auth/registration/check', { bodyLimit: 4096 }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');

    const ip = resolveClientIp(request, options.clientIpHeader);
    if (!checkLimits.hit(ip, REGISTRATION_CHECK_LIMIT).allowed) {
      throw new AppError(429, 'RATE_LIMITED', 'Too many requests. Please try again later.');
    }

    return getService().checkAvailability(request.body);
  });

  app.post('/auth/registration/complete', {
    preHandler: [app.requireAuth],
  }, async (request) => getService().completeRegistration(request.auth.user!, request.body));
};
