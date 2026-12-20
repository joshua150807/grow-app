import type { FastifyPluginAsync } from 'fastify';
import {
  createLeitfragenLetterService,
  type LeitfragenLetterService,
} from '../../modules/leitfragen/leitfragenLetterService.js';
import { createLeitfragenService, type LeitfragenService } from '../../modules/leitfragen/leitfragenService.js';

export type LeitfragenRoutesOptions = {
  leitfragenService?: LeitfragenService;
  leitfragenLetterService?: LeitfragenLetterService;
};

export const leitfragenRoutes: FastifyPluginAsync<LeitfragenRoutesOptions> = async (app, options) => {
  let service: LeitfragenService | undefined;
  const getService = () => options.leitfragenService ?? (service ??= createLeitfragenService());
  let letterService: LeitfragenLetterService | undefined;
  const getLetterService = () => options.leitfragenLetterService ?? (letterService ??= createLeitfragenLetterService());

  app.get('/leitfragen/answers', {
    preHandler: [app.requireAuth],
  }, async (request) => getService().list(request.auth.user!));

  app.put('/leitfragen/answers/:questionKey', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'leitfragen.save', max: 60, windowMs: 60_000 })],
  }, async (request) => getService().saveAnswer(request.auth.user!, request.params, request.body));

  // "Brief an mich": sealed until deliver_at, the body never leaves the server before that.
  app.get('/leitfragen/letters', {
    preHandler: [app.requireAuth],
  }, async (request) => getLetterService().list(request.auth.user!));

  app.post('/leitfragen/letters', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'leitfragen.letters.create', max: 10, windowMs: 60_000 })],
  }, async (request, reply) => {
    const result = await getLetterService().create(request.auth.user!, request.body);
    return reply.code(result.created ? 201 : 200).send({ letter: result.letter });
  });

  app.post('/leitfragen/letters/:letterId/open', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'leitfragen.letters.open', max: 30, windowMs: 60_000 })],
  }, async (request) => getLetterService().open(request.auth.user!, request.params));

  app.delete('/leitfragen/letters/:letterId', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'leitfragen.letters.delete', max: 20, windowMs: 60_000 })],
  }, async (request, reply) => {
    await getLetterService().remove(request.auth.user!, request.params);
    return reply.code(204).send();
  });
};
