import type { FastifyPluginAsync } from 'fastify';
import {
  createExerciseLibraryService,
  type ExerciseLibraryService,
} from '../../modules/exerciseLibrary/exerciseLibraryService.js';

export type TrainingLibraryRoutesOptions = {
  exerciseLibraryService?: ExerciseLibraryService;
};

const MINUTE = 60_000;

/** Übungsbibliothek (training V2): browse system exercises, details with media, favorites. */
export const trainingLibraryRoutes: FastifyPluginAsync<TrainingLibraryRoutesOptions> = async (app, options) => {
  let runtimeService: ExerciseLibraryService | null = null;
  const service = () => options.exerciseLibraryService ?? (runtimeService ??= createExerciseLibraryService({
    warn: (context, message) => app.log.warn(context, message),
  }));

  const reads = [app.requireAuth, app.rateLimit({ name: 'training.library.read', max: 240, windowMs: MINUTE })];
  const writes = [app.requireAuth, app.rateLimit({ name: 'training.library.favorite', max: 120, windowMs: MINUTE })];

  app.get('/training/library/home', { preHandler: reads }, async (request) => service().home(request.auth.user!));
  app.get('/training/library/exercises', { preHandler: reads }, async (request) => (
    service().list(request.auth.user!, request.query)
  ));
  app.get('/training/library/exercises/:exerciseId', { preHandler: reads }, async (request) => (
    service().detail(request.auth.user!, request.params)
  ));
  app.put('/training/library/favorites/:exerciseId', { preHandler: writes }, async (request) => (
    service().setFavorite(request.auth.user!, request.params, true)
  ));
  app.delete('/training/library/favorites/:exerciseId', { preHandler: writes }, async (request) => (
    service().setFavorite(request.auth.user!, request.params, false)
  ));
};
