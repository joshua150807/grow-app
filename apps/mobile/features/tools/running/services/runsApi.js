import { ProfileApiError, requestProfileV1 } from '../../../profile/services/profiles';
import { assignBody } from '../utils/plannedRun';
import { chunk, RUN_IMPORT_BATCH_SIZE } from './runImportMapper';

const REQUEST_TIMEOUT_MS = 20_000;

async function withTimeout(path, init, { timeoutMs = REQUEST_TIMEOUT_MS, setTimeoutFn = setTimeout, clearTimeoutFn = clearTimeout, request = requestProfileV1 } = {}) {
  const controller = new AbortController();
  let didTimeout = false;
  const timeout = setTimeoutFn(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);
  try {
    return await request(path, { ...init, signal: controller.signal }, (payload) => payload);
  } catch (error) {
    if (didTimeout) {
      throw new ProfileApiError('Runs request timed out.', { code: 'RUNS_REQUEST_TIMEOUT' });
    }
    throw error;
  } finally {
    clearTimeoutFn(timeout);
  }
}

/**
 * Lädt Läufe in Batches hoch. Idempotent: wiederholtes Hochladen derselben Läufe ist harmlos.
 * @returns {{ received: number, created: number, updated: number, unchanged: number }}
 */
export async function importRuns(runs, options = {}) {
  const totals = { received: 0, created: 0, updated: 0, unchanged: 0 };
  for (const batch of chunk(runs, RUN_IMPORT_BATCH_SIZE)) {
    const result = await withTimeout('/v1/runs/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ runs: batch }),
    }, options);
    totals.received += Number(result?.received) || 0;
    totals.created += Number(result?.created) || 0;
    totals.updated += Number(result?.updated) || 0;
    totals.unchanged += Number(result?.unchanged) || 0;
  }
  return totals;
}

export function normalizeRun(row) {
  return {
    id: row.id,
    source: row.source,
    sourceAppName: row.source_app_name ?? null,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    durationSeconds: Number(row.duration_seconds) || 0,
    distanceMeters: row.distance_meters === null || row.distance_meters === undefined
      ? null
      : Number(row.distance_meters),
    paceSecondsPerKm: row.pace_seconds_per_km ?? null,
    trainingSessionId: row.training_session_id ?? null,
    trainingDayId: row.training_day_id ?? null,
    trainingDayName: row.training_day_name ?? null,
    trainingSessionV2Id: row.training_session_v2_id ?? null,
    trainingPlanId: row.training_plan_id ?? null,
    trainingUnitId: row.training_unit_id ?? null,
    trainingUnitName: row.training_unit_name ?? null,
  };
}

export async function fetchRuns({ limit = 50, before } = {}, options = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (before) params.set('before', before);
  const result = await withTimeout(`/v1/runs?${params.toString()}`, { method: 'GET' }, options);
  return Array.isArray(result?.runs) ? result.runs.map(normalizeRun) : [];
}

/** Ordnet einen Lauf einem Lauftag aus dem Trainingsplan zu (legt die Laufeinheit an). */
/** @param target Ergebnis von parsePlannedTarget (Training V2 oder alter Lauftag) */
export async function assignRun(runId, target, options = {}) {
  const result = await withTimeout(`/v1/runs/${encodeURIComponent(runId)}/assign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(assignBody(target)),
  }, options);
  return { run: normalizeRun(result.run), created: result.created === true };
}
