// Lokale Warteschlange für offline geloggte Trainingseinheiten (pro Nutzer).
//
// Jede Einheit bekommt beim Speichern eine clientseitige UUID, die später als
// training_sessions.id verwendet wird. Dadurch ist der Upload idempotent: Ein
// erneuter Versuch nach Netzabbruch erzeugt keine Duplikate.

import { createClientSessionId, createOwnerQueue } from '../../../../lib/offline/createOwnerQueue';

const queue = createOwnerQueue({ prefix: 'grow.training.sessionQueue.v1', maxEntries: 200 });

export { createClientSessionId };
export const getTrainingSessionQueue = (ownerId) => queue.get(ownerId);
export const enqueueTrainingSession = (ownerId, entry) => queue.enqueue(ownerId, entry);
export const removeTrainingSessionQueueEntry = (ownerId, id) => queue.remove(ownerId, id);
export const scheduleTrainingSessionRetry = (ownerId, id, options) => queue.scheduleRetry(ownerId, id, options);
export const markTrainingSessionTerminal = (ownerId, id, errorCode) => queue.markTerminal(ownerId, id, errorCode);
// Einen fehlgeschlagenen Eintrag erneut versuchen (z. B. nach Nutzeraktion).
export const resetTrainingSessionQueueEntry = (ownerId, id) => queue.reset(ownerId, id);
export const purgeTrainingSessionQueue = (ownerId) => queue.purge(ownerId);
export const subscribeTrainingSessionQueue = (listener) => queue.subscribe(listener);
