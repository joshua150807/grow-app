import type { FastifyPluginAsync } from 'fastify';
import { createAgeService, type AgeService } from '../../modules/age/ageService.js';

export type AgeRoutesOptions = { ageService?: AgeService };

export const ageRoutes: FastifyPluginAsync<AgeRoutesOptions> = async (app, options) => {
  let runtimeService: AgeService | null = null;
  const service = () => options.ageService ?? (runtimeService ??= createAgeService());

  app.get('/me/age', { preHandler: [app.requireAuth] }, async (request) => ({
    age: await service().getStatus(request.auth.user!),
  }));

  // Once per account: { "birthDate": "YYYY-MM-DD", "source": "registration" | "prompt" }.
  app.put('/me/age', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'me.age.declare', max: 10, windowMs: 60 * 60 * 1000 })],
  }, async (request) => ({
    age: await service().declare(request.auth.user!, request.body),
  }));
};
