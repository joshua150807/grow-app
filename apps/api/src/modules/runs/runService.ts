import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import {
  createRunRepository,
  type RunRecord,
  type RunRepository,
  type RunSessionValues,
} from './runRepository.js';
import {
  RUN_FUTURE_TOLERANCE_MS,
  runAssignRequestSchema,
  runIdSchema,
  runImportRequestSchema,
  runListQuerySchema,
  runResponseSchema,
  type RunResponse,
} from './runSchemas.js';

export type RunService = ReturnType<typeof createRunService>;

/** Pace erst ab 100 m berechnen, sonst entstehen unsinnige Werte (z. B. Laufband ohne Distanz). */
const MIN_DISTANCE_FOR_PACE_METERS = 100;

function paceSecondsPerKm(record: Pick<RunRecord, 'distance_meters' | 'duration_seconds'>): number | null {
  return record.distance_meters !== null && record.distance_meters >= MIN_DISTANCE_FOR_PACE_METERS
    ? Math.round(record.duration_seconds / (record.distance_meters / 1000))
    : null;
}

export function mapRun(record: RunRecord): RunResponse {
  return runResponseSchema.parse({ ...record, pace_seconds_per_km: paceSecondsPerKm(record) });
}

/** Werte für die Laufeinheit im Format der manuellen Eingabe (Minuten, km, "m:ss"). */
export function toSessionValues(record: RunRecord): RunSessionValues {
  const pace = paceSecondsPerKm(record);
  return {
    durationMinutes: Math.max(1, Math.round(record.duration_seconds / 60)),
    distanceKm: record.distance_meters !== null && record.distance_meters > 0
      ? Math.round(record.distance_meters / 10) / 100
      : null,
    pace: pace === null ? null : `${Math.floor(pace / 60)}:${String(pace % 60).padStart(2, '0')}`,
  };
}

export function createRunService(
  repository: RunRepository = createRunRepository(),
  now: () => number = Date.now,
) {
  async function requireRun(userId: string, runId: string) {
    const run = await repository.find(userId, runId);
    if (!run) throw new AppError(404, 'RUN_NOT_FOUND', 'Run was not found.');
    return run;
  }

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

    /**
     * Ordnet einen importierten Lauf einem Lauftag aus dem eigenen Trainingsplan zu und legt
     * dafür eine Laufeinheit an. Wiederholung mit demselben Tag ist idempotent (created=false).
     */
    async assign(user: AuthUser, runIdValue: unknown, body: unknown) {
      const runId = runIdSchema.parse(runIdValue);
      const input = runAssignRequestSchema.parse(body);

      const run = await requireRun(user.id, runId);
      if (run.training_session_id) {
        if (run.training_day_id === input.day_id) return { run: mapRun(run), created: false };
        throw new AppError(409, 'RUN_ALREADY_ASSIGNED', 'Run is already assigned to a training session.');
      }

      const day = await repository.findTrainingDay(user.id, input.day_id);
      if (!day) throw new AppError(404, 'TRAINING_DAY_NOT_FOUND', 'Training day was not found.');
      if (day.day_type !== 'run') {
        throw new AppError(400, 'TRAINING_DAY_NOT_RUN', 'Only run days can be completed with a run.');
      }

      const assigned = await repository.assignToDay(user.id, runId, day, toSessionValues(run));
      const updated = await requireRun(user.id, runId);
      if (!assigned) {
        // Paralleler Request war schneller.
        if (updated.training_day_id === input.day_id) return { run: mapRun(updated), created: false };
        throw new AppError(409, 'RUN_ALREADY_ASSIGNED', 'Run is already assigned to a training session.');
      }
      return { run: mapRun(updated), created: true };
    },
  };
}
