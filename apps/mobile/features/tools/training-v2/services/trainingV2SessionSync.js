// Upload offline abgeschlossener Training-V2-Einheiten (OFF-5).
//
// Die Outbox enthält den fertigen API-Payload. Er wird unverändert gesendet
// (gleicher idempotencyKey, gleiche Zeitstempel), daher ist jeder Versuch eine
// sichere Wiederholung: Der Server legt eine Einheit höchstens einmal an.
// Muster wie der Trainings-Sync aus OFF-3 und deepWorkSyncWorker.

import { getCurrentUserId } from '../../../../services/authUser';
import {
  getTrainingV2Outbox,
  isTrainingV2Offline,
  markTrainingV2OutboxTerminal,
  removeTrainingV2OutboxEntry,
  scheduleTrainingV2OutboxRetry,
} from './trainingV2Offline';
import { createTrainingV2Session } from './trainingV2Api';

const BASE_RETRY_MS = 5_000;
const MAX_RETRY_MS = 15 * 60 * 1_000;
const MAX_ATTEMPTS = 12;
const MAX_ENTRIES_PER_RUN = 25;
const syncFlights = new Map();

export function calculateTrainingV2RetryDelay(attempts, random = Math.random) {
  const exponent = Math.max(Number.isInteger(attempts) ? attempts : 0, 0);
  const base = Math.min(BASE_RETRY_MS * (2 ** exponent), MAX_RETRY_MS);
  const jitter = 0.9 + Math.min(Math.max(Number(random()) || 0, 0), 1) * 0.2;
  return Math.min(Math.round(base * jitter), MAX_RETRY_MS);
}

// offline: Lauf stoppen, später erneut · retry: mit Backoff erneut ·
// auth: Lauf stoppen, Eintrag unverändert · terminal: nicht automatisch wiederholen.
export function classifyTrainingV2SyncError(error) {
  const code = typeof error?.code === 'string' && error.code ? error.code.slice(0, 100) : 'UNKNOWN';
  const status = Number(error?.status) || null;

  if (code === 'TRAINING_V2_NETWORK_ERROR') return { type: 'offline', code };
  if (status === 401 || error?.name === 'TrainingV2AuthError') return { type: 'auth', code };
  // 5xx bzw. unlesbare Antwort: Ergebnis unbekannt → dieselbe Anfrage später erneut.
  if (code === 'TRAINING_V2_CONTRACT_ERROR' || status === 408 || status === 429 || (status && status >= 500)) {
    return { type: 'retry', code };
  }
  // 400 (Eingaben abgelehnt), 404 (Plan/Einheit gelöscht), 409 (Konflikt) und
  // sonstige 4xx ändern sich durch Wiederholen nicht.
  if (status && status >= 400 && status < 500) return { type: 'terminal', code };
  if (code === 'TRAINING_V2_API_URL_MISSING' || code === 'TRAINING_V2_API_URL_INVALID') {
    return { type: 'auth', code };
  }
  return { type: 'retry', code };
}

async function runSyncInternal(ownerId, { now = Date.now, random = Math.random } = {}) {
  const entries = await getTrainingV2Outbox(ownerId);
  let processed = 0;
  let synced = 0;

  for (const entry of entries) {
    if (processed >= MAX_ENTRIES_PER_RUN) break;
    if (entry.status === 'terminal') continue;
    if (entry.nextAttemptAt && new Date(entry.nextAttemptAt).getTime() > now()) continue;
    if (isTrainingV2Offline()) return { processed, synced, stopped: 'offline' };

    // Einträge gehören genau diesem Nutzer; bei Kontowechsel sofort aufhören.
    const currentOwnerId = await getCurrentUserId().catch(() => null);
    if (currentOwnerId !== ownerId) return { processed, synced, stopped: 'auth' };

    processed += 1;
    try {
      await createTrainingV2Session(entry.payload, { ownerId });
      await removeTrainingV2OutboxEntry(ownerId, entry.clientSessionId);
      synced += 1;
    } catch (error) {
      const classification = classifyTrainingV2SyncError(error);
      if (classification.type === 'auth') return { processed, synced, stopped: 'auth' };
      // Kein Netz: keine Wartezeit einplanen, der Reconnect stößt den Upload an.
      if (classification.type === 'offline') return { processed, synced, stopped: 'offline' };

      if (classification.type === 'terminal' || entry.attempts + 1 >= MAX_ATTEMPTS) {
        await markTrainingV2OutboxTerminal(ownerId, entry.clientSessionId, classification.code);
        continue;
      }

      const delay = calculateTrainingV2RetryDelay(entry.attempts, random);
      await scheduleTrainingV2OutboxRetry(ownerId, entry.clientSessionId, {
        nextAttemptAt: new Date(now() + delay).toISOString(),
        errorCode: classification.code,
      });
    }
  }

  return { processed, synced, stopped: null };
}

export function runTrainingV2SessionSync(ownerId, options) {
  if (!ownerId) return Promise.resolve({ processed: 0, synced: 0, stopped: 'auth' });
  if (syncFlights.has(ownerId)) return syncFlights.get(ownerId);

  const flight = runSyncInternal(ownerId, options);
  syncFlights.set(ownerId, flight);
  flight.finally(() => {
    if (syncFlights.get(ownerId) === flight) syncFlights.delete(ownerId);
  }).catch(() => {});
  return flight;
}

export async function triggerTrainingV2SessionSyncForCurrentUser(options) {
  if (isTrainingV2Offline()) return { processed: 0, synced: 0, stopped: 'offline' };
  const ownerId = await getCurrentUserId().catch(() => null);
  if (!ownerId) return { processed: 0, synced: 0, stopped: 'auth' };
  return runTrainingV2SessionSync(ownerId, options);
}
