// Offline-Anbindung von Training V2 (OFF-5). Alle Offline-Abhängigkeiten der
// Training-V2-Module laufen über diese eine Datei, damit die bestehenden Tests
// sie mit einem neutralen Stub ersetzen können (siehe testing/loadModule.cjs).
//
// - Lese-Cache: jede erfolgreiche GET-Antwort der Training-API wird pro Nutzer
//   gespeichert (preloadedTools → persistiert, beim Abmelden gelöscht) und bei
//   einem Netzwerkfehler stattdessen zurückgegeben.
// - Outbox: offline abgeschlossene Trainings warten lokal auf den Upload.

import {
  createTrackedFetch,
  isOfflineNow,
  reportOfflineWriteBlocked,
} from '../../../../lib/offline/connectivity';
import { isNetworkError, OFFLINE_WRITE_MESSAGE } from '../../../../lib/offline/networkErrors';
import { createOwnerQueue } from '../../../../lib/offline/createOwnerQueue';
import {
  clearPreloadedToolData,
  getPreloadedToolData,
  setPreloadedToolData,
} from '../../../../lib/preloadedTools';
import { readStoredSessionUserId } from '../../../../services/offlineSession';

export { OFFLINE_WRITE_MESSAGE };

export const isTrainingV2Offline = () => isOfflineNow();
export const reportTrainingV2WriteBlocked = () => reportOfflineWriteBlocked();
export const isTrainingV2TransportError = (error) => isNetworkError(error);
export const readTrainingV2StoredOwnerId = () => readStoredSessionUserId();

// Meldet Fehlschläge/Erfolge an die Online-Erkennung (Banner, Reconnect-Sync).
export const trainingV2Fetch = createTrackedFetch((...args) => fetch(...args));

// --- Lese-Cache ------------------------------------------------------------

const READ_PREFIX = 'trainingV2:get:';
const READ_INDEX_KEY = 'trainingV2:getIndex';
const MAX_READ_ENTRIES = 80;

export function rememberTrainingV2Read(path, payload) {
  if (typeof path !== 'string' || payload === undefined) return;
  setPreloadedToolData(`${READ_PREFIX}${path}`, payload);

  const index = Array.isArray(getPreloadedToolData(READ_INDEX_KEY)) ? getPreloadedToolData(READ_INDEX_KEY) : [];
  const nextIndex = [...index.filter((entry) => entry !== path), path];
  // Älteste Einträge verwerfen, damit der Speicher nicht unbegrenzt wächst.
  while (nextIndex.length > MAX_READ_ENTRIES) {
    clearPreloadedToolData(`${READ_PREFIX}${nextIndex.shift()}`);
  }
  setPreloadedToolData(READ_INDEX_KEY, nextIndex);
}

// Liefert die zuletzt gespeicherte Rohantwort oder undefined.
export function recallTrainingV2Read(path) {
  const cached = getPreloadedToolData(`${READ_PREFIX}${path}`);
  return cached === null ? undefined : cached;
}

// --- Outbox ----------------------------------------------------------------

const outbox = createOwnerQueue({ prefix: 'grow.trainingV2.sessionOutbox.v1', maxEntries: 100 });

export const getTrainingV2Outbox = (ownerId) => outbox.get(ownerId);
export const removeTrainingV2OutboxEntry = (ownerId, id) => outbox.remove(ownerId, id);
export const scheduleTrainingV2OutboxRetry = (ownerId, id, options) => outbox.scheduleRetry(ownerId, id, options);
export const markTrainingV2OutboxTerminal = (ownerId, id, errorCode) => outbox.markTerminal(ownerId, id, errorCode);
export const subscribeTrainingV2Outbox = (listener) => outbox.subscribe(listener);

// Legt ein abgeschlossenes Training (fertiger API-Payload) in die Outbox. Der
// Payload wird später unverändert gesendet: gleicher idempotencyKey, gleiche
// Zeitstempel → der Server erkennt eine Wiederholung und legt nichts doppelt an.
export function enqueueTrainingV2Session(ownerId, payload, display = {}) {
  return outbox.enqueue(ownerId, {
    clientSessionId: payload.idempotencyKey,
    performedAt: payload.endedAt ?? new Date().toISOString(),
    createdAt: new Date().toISOString(),
    payload,
    display,
  });
}
