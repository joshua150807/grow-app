// Helfer für Tools, die offline nur lesbar sind.
// Explizite .js-Endungen: Metro und Node (Tests) lösen sie identisch auf.

import { isOfflineNow, reportOfflineWriteBlocked } from './connectivity.js';
import {
  createOfflineError,
  isNetworkError,
  OFFLINE_READ_MESSAGE,
  OFFLINE_WRITE_MESSAGE,
} from './networkErrors.js';

export { OFFLINE_READ_MESSAGE, OFFLINE_WRITE_MESSAGE, createOfflineError, isOfflineNow };

// Schreibzugriffe sofort ablehnen, wenn offline. Ohne diesen Schutz hängt ein
// Request bei abgelaufenem Token bis zu ~30 s im Supabase-Refresh-Retry.
export function assertOnline(message = OFFLINE_WRITE_MESSAGE) {
  if (isOfflineNow()) {
    reportOfflineWriteBlocked();
    throw createOfflineError(message);
  }
}

// Für Hooks mit optimistischen Updates: vor dem Update prüfen, damit nichts
// kurz umspringt. Gibt true zurück, wenn die Aktion blockiert wurde.
export function blockIfOffline() {
  if (!isOfflineNow()) return false;
  reportOfflineWriteBlocked();
  return true;
}

// Fehler, die durch fehlendes Netz entstanden sind (nicht Validierung/RLS).
export function isOfflineFailure(error) {
  return error?.code === 'OFFLINE' || isNetworkError(error);
}

// Lesen: Gibt es gecachte Daten, ist ein Offline-Fehler kein Fehlerzustand.
export function shouldKeepCachedDataOnError(error, hasCachedData) {
  return Boolean(hasCachedData) && (isOfflineFailure(error) || isOfflineNow());
}

export function offlineAwareMessage(error, fallback, offlineMessage = OFFLINE_WRITE_MESSAGE) {
  return isOfflineFailure(error) ? offlineMessage : fallback;
}

export const OFFLINE_NO_CACHE_MESSAGE = 'Du bist offline und diese Daten sind noch nicht auf dem Gerät gespeichert. Öffne das Tool einmal mit Internet.';

export function offlineAwareLoadMessage(error, fallback) {
  return isOfflineFailure(error) || isOfflineNow() ? OFFLINE_NO_CACHE_MESSAGE : fallback;
}
