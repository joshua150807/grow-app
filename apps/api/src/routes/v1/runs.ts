import type { FastifyPluginAsync } from 'fastify';
import { createRunService, type RunService } from '../../modules/runs/runService.js';

export type RunRoutesOptions = {
  runService?: RunService;
};

export const runRoutes: FastifyPluginAsync<RunRoutesOptions> = async (app, options) => {
  let runtimeService: RunService | null = null;
  const getService = () => options.runService ?? (runtimeService ??= createRunService());

  app.get('/runs', { preHandler: [app.requireAuth] }, async (request) => ({
    runs: await getService().list(request.auth.user!, request.query),
  }));

  app.post('/runs/import', {
    preHandler: [app.requireAuth],
    // 100 Läufe mit allen Feldern liegen deutlich unter 64 KB.
    bodyLimit: 64 * 1024,
  }, async (request) => getService().importRuns(request.auth.user!, request.body));
};
