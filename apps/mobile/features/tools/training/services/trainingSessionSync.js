// Offline-first Speichern von Trainingseinheiten + Hintergrund-Sync.
//
// Online: direkt speichern (wie bisher), aber mit Client-UUID → idempotent.
// Offline oder Netzabbruch: lokal in die Queue, Upload sobald das Netz zurück
// ist (Reconnect, App-Fokus, App-Start). Muster wie deepWorkSyncWorker.

import { getCurrentUserId } from '../../../../services/authUser';
import { isOfflineNow } from '../../../../lib/offline/connectivity';
import { isNetworkError } from '../../../../lib/offline/networkErrors';
import { logger } from '../../../../lib/logger';
import { createTrainingSession, validateTrainingSessionInput } from './trainingSessionService';
import {
  createClientSessionId,
  enqueueTrainingSession,
  getTrainingSessionQueue,
  markTrainingSessionTerminal,
  removeTrainingSessionQueueEntry,
  scheduleTrainingSessionRetry,
} from './trainingSessionQueue';

const BASE_RETRY_MS = 5_000;
const MAX_RETRY_MS = 15 * 60 * 1_000;
const MAX_ATTEMPTS = 12;
const MAX_ENTRIES_PER_RUN = 25;
const syncFlights = new Map();

function errorCodeOf(error) {
  if (typeof error?.code === 'string' && error.code) return error.code.slice(0, 100);
  if (error?.status) return `HTTP_${error.status}`;
  return 'UNKNOWN';
}

export function calculateTrainingRetryDelay(attempts, random = Math.random) {
  const exponent = Math.max(Number.isInteger(attempts) ? attempts : 0, 0);
  const base = Math.min(BASE_RETRY_MS * (2 ** exponent), MAX_RETRY_MS);
  const jitter = 0.9 + Math.min(Math.max(Number(random()) || 0, 0), 1) * 0.2;
  return Math.min(Math.round(base * jitter), MAX_RETRY_MS);
}

// retry: später erneut · auth: Lauf stoppen, Eintrag bleibt · terminal: nicht
// automatisch wiederholen (z. B. Trainingstag inzwischen gelöscht, RLS).
export function classifyTrainingSyncError(error) {
  const code = errorCodeOf(error);
  const status = Number(error?.status) || null;

  if (isNetworkError(error)) return { type: 'retry', code };
  if (status === 401 || code === 'PGRST301' || code === 'PGRST303' || /jwt/i.test(error?.message ?? '')) {
    return { type: 'auth', code };
  }
  if (status === 408 || status === 429 || (status >= 500 && status <= 599)) return { type: 'retry', code };
  // Postgres: 23503 FK (Plan/Tag gelöscht), 23502/23514 Constraint, 42501 RLS,
  // 22xxx ungültige Daten, PGRST204/42703 fehlende Spalte.
  if (/^(23503|23502|23514|42501|22\d{3}|PGRST204|42703)$/.test(code)) return { type: 'terminal', code };
  if (status >= 400 && status <= 499) return { type: 'terminal', code };
  if (error instanceof Error && !error.code) {
    // Validierungsfehler aus dem Service (deutsche Meldung) → terminal.
    return { type: 'terminal', code: 'VALIDATION' };
  }
  return { type: 'retry', code };
}

function buildEntry({ clientSessionId, performedAt, payload, display }) {
  return {
    clientSessionId,
    performedAt,
    createdAt: new Date().toISOString(),
    payload,
    display,
  };
}

/**
 * Speichert eine Trainingseinheit. Gibt { status: 'synced' | 'queued', id } zurück.
 * Validierungsfehler werden wie bisher geworfen (Nutzer kann korrigieren).
 */
export async function saveTrainingSessionOfflineFirst(payload, { display = {} } = {}) {
  validateTrainingSessionInput(payload);

  const userId = await getCurrentUserId();
  if (!userId) throw new Error('Kein eingeloggter Nutzer gefunden.');

  const clientSessionId = createClientSessionId();
  const performedAt = new Date().toISOString();

  if (!isOfflineNow()) {
    try {
      const saved = await createTrainingSession({ ...payload, userId, clientSessionId, performedAt });
      return { status: 'synced', id: saved?.id ?? clientSessionId };
    } catch (error) {
      if (!isNetworkError(error)) throw error;
      logger.debug('[TrainingSync] Online save hit a network error, queueing.');
    }
  }

  await enqueueTrainingSession(userId, buildEntry({ clientSessionId, performedAt, payload, display }));
  return { status: 'queued', id: clientSessionId };
}

async function runTrainingSessionSyncInternal(userId, { now = Date.now, random = Math.random } = {}) {
  const entries = await getTrainingSessionQueue(userId);
  let processed = 0;
  let synced = 0;

  for (const entry of entries) {
    if (processed >= MAX_ENTRIES_PER_RUN) break;
    if (entry.status === 'terminal') continue;
    if (entry.nextAttemptAt && new Date(entry.nextAttemptAt).getTime() > now()) continue;
    if (isOfflineNow()) return { processed, synced, stopped: 'offline' };

    // Eintrag gehört genau diesem Nutzer; bei Nutzerwechsel sofort aufhören.
    const currentUserId = await getCurrentUserId().catch(() => null);
    if (currentUserId !== userId) return { processed, synced, stopped: 'auth' };

    processed += 1;
    try {
      await createTrainingSession({
        ...entry.payload,
        userId,
        clientSessionId: entry.clientSessionId,
        performedAt: entry.performedAt,
      });
      await removeTrainingSessionQueueEntry(userId, entry.clientSessionId);
      synced += 1;
    } catch (error) {
      const classification = classifyTrainingSyncError(error);
      logger.debug('[TrainingSync] Upload failed:', classification.type, classification.code);

      if (classification.type === 'auth') return { processed, synced, stopped: 'auth' };
      // Kein Netz: keine Wartezeit einplanen (sonst würde der Upload beim
      // Reconnect übersprungen) und nicht gegen das Versuchslimit zählen.
      if (isNetworkError(error)) return { processed, synced, stopped: 'offline' };

      if (classification.type === 'terminal' || entry.attempts + 1 >= MAX_ATTEMPTS) {
        await markTrainingSessionTerminal(userId, entry.clientSessionId, classification.code);
      } else {
        const delay = calculateTrainingRetryDelay(entry.attempts, random);
        await scheduleTrainingSessionRetry(userId, entry.clientSessionId, {
          nextAttemptAt: new Date(now() + delay).toISOString(),
          errorCode: classification.code,
        });
      }
    }
  }

  return { processed, synced, stopped: null };
}

export function runTrainingSessionSync(userId, options) {
  if (!userId) return Promise.resolve({ processed: 0, synced: 0, stopped: 'auth' });
  if (syncFlights.has(userId)) return syncFlights.get(userId);

  const flight = runTrainingSessionSyncInternal(userId, options);
  syncFlights.set(userId, flight);
  flight.finally(() => {
    if (syncFlights.get(userId) === flight) syncFlights.delete(userId);
  }).catch(() => {});
  return flight;
}

export async function triggerTrainingSessionSyncForCurrentUser(options) {
  if (isOfflineNow()) return { processed: 0, synced: 0, stopped: 'offline' };
  const userId = await getCurrentUserId().catch(() => null);
  if (!userId) return { processed: 0, synced: 0, stopped: 'auth' };
  return runTrainingSessionSync(userId, options);
}
