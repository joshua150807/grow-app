import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import { createRunRepository, type RunRecord, type RunRepository } from './runRepository.js';
import {
  RUN_FUTURE_TOLERANCE_MS,
  runImportRequestSchema,
  runListQuerySchema,
  runResponseSchema,
  type RunResponse,
} from './runSchemas.js';

export type RunService = ReturnType<typeof createRunService>;

/** Pace erst ab 100 m berechnen, sonst entstehen unsinnige Werte (z. B. Laufband ohne Distanz). */
const MIN_DISTANCE_FOR_PACE_METERS = 100;

export function mapRun(record: RunRecord): RunResponse {
  const pace = record.distance_meters !== null && record.distance_meters >= MIN_DISTANCE_FOR_PACE_METERS
    ? Math.round(record.duration_seconds / (record.distance_meters / 1000))
    : null;
  return runResponseSchema.parse({ ...record, pace_seconds_per_km: pace });
}

export function createRunService(
  repository: RunRepository = createRunRepository(),
  now: () => number = Date.now,
) {
  return {
    async importRuns(user: AuthUser, body: unknown) {
      const input = runImportRequestSchema.parse(body);
      const latestAllowed = now() + RUN_FUTURE_TOLERANCE_MS;
      const futureIndex = input.runs.findIndex((run) => Date.parse(run.ended_at) > latestAllowed);
      if (futureIndex !== -1) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Runs must not end in the future.', {
          index: futureIndex,
        });
      }
      const result = await repository.upsertMany(user.id, input.runs);
      return { received: input.runs.length, ...result };
    },

    async list(user: AuthUser, query: unknown) {
      const options = runListQuerySchema.parse(query ?? {});
      const records = await repository.list(user.id, options);
      return records.map(mapRun);
    },
  };
}
