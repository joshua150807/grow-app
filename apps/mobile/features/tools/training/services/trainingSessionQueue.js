// Lokale Warteschlange für offline geloggte Trainingseinheiten (pro Nutzer).
//
// Jede Einheit bekommt beim Speichern eine clientseitige UUID, die später als
// training_sessions.id verwendet wird. Dadurch ist der Upload idempotent: Ein
// erneuter Versuch nach Netzabbruch erzeugt keine Duplikate.

import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_PREFIX = 'grow.training.sessionQueue.v1';
const MAX_ENTRIES = 200;

const listeners = new Set();
let writeChain = Promise.resolve();

function isValidOwnerId(ownerId) {
  return typeof ownerId === 'string' && ownerId.length > 0 && ownerId.trim() === ownerId;
}

function storageKey(ownerId) {
  return `${STORAGE_PREFIX}:${ownerId}`;
}

function emit(ownerId) {
  listeners.forEach((listener) => {
    try {
      listener(ownerId);
    } catch {
      // Listener-Fehler ignorieren.
    }
  });
}

function normalizeEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  if (typeof entry.clientSessionId !== 'string' || !entry.clientSessionId) return null;
  if (!entry.payload || typeof entry.payload !== 'object') return null;
  return {
    clientSessionId: entry.clientSessionId,
    performedAt: typeof entry.performedAt === 'string' ? entry.performedAt : new Date().toISOString(),
    createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : new Date().toISOString(),
    payload: entry.payload,
    display: entry.display && typeof entry.display === 'object' ? entry.display : {},
    attempts: Number.isInteger(entry.attempts) && entry.attempts >= 0 ? entry.attempts : 0,
    nextAttemptAt: typeof entry.nextAttemptAt === 'string' ? entry.nextAttemptAt : null,
    status: entry.status === 'terminal' ? 'terminal' : 'pending',
    lastErrorCode: typeof entry.lastErrorCode === 'string' ? entry.lastErrorCode : null,
  };
}

async function readEntries(ownerId) {
  if (!isValidOwnerId(ownerId)) return [];
  try {
    const raw = await AsyncStorage.getItem(storageKey(ownerId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return (Array.isArray(parsed?.entries) ? parsed.entries : [])
      .map(normalizeEntry)
      .filter(Boolean);
  } catch {
    return [];
  }
}

// Alle Änderungen laufen nacheinander, damit parallele Updates nichts verlieren.
function updateEntries(ownerId, updater) {
  const operation = writeChain.then(async () => {
    const entries = await readEntries(ownerId);
    const nextEntries = updater(entries).slice(-MAX_ENTRIES);
    if (nextEntries.length === 0) {
      await AsyncStorage.removeItem(storageKey(ownerId));
    } else {
      await AsyncStorage.setItem(storageKey(ownerId), JSON.stringify({ entries: nextEntries }));
    }
    return nextEntries;
  });
  writeChain = operation.catch(() => {});
  return operation.then((entries) => {
    emit(ownerId);
    return entries;
  });
}

export function createClientSessionId({ cryptoImpl = globalThis.crypto, random = Math.random } = {}) {
  if (typeof cryptoImpl?.randomUUID === 'function') {
    const id = String(cryptoImpl.randomUUID());
    if (/^[0-9a-f-]{36}$/i.test(id)) return id;
  }

  const bytes = new Array(16);
  if (typeof cryptoImpl?.getRandomValues === 'function') {
    const array = new Uint8Array(16);
    cryptoImpl.getRandomValues(array);
    for (let index = 0; index < 16; index += 1) bytes[index] = array[index];
  } else {
    for (let index = 0; index < 16; index += 1) bytes[index] = Math.floor(random() * 256) & 0xff;
  }

  // RFC 4122 Version 4.
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function getTrainingSessionQueue(ownerId) {
  return readEntries(ownerId);
}

export function enqueueTrainingSession(ownerId, entry) {
  if (!isValidOwnerId(ownerId)) return Promise.reject(new Error('Nicht eingeloggt'));
  const normalized = normalizeEntry({ ...entry, attempts: 0, status: 'pending', nextAttemptAt: null });
  if (!normalized) return Promise.reject(new Error('Ungültige Trainingseinheit.'));

  return updateEntries(ownerId, (entries) => [
    ...entries.filter((item) => item.clientSessionId !== normalized.clientSessionId),
    normalized,
  ]);
}

export function removeTrainingSessionQueueEntry(ownerId, clientSessionId) {
  return updateEntries(ownerId, (entries) => (
    entries.filter((item) => item.clientSessionId !== clientSessionId)
  ));
}

export function scheduleTrainingSessionRetry(ownerId, clientSessionId, { nextAttemptAt, errorCode }) {
  return updateEntries(ownerId, (entries) => entries.map((item) => (
    item.clientSessionId === clientSessionId
      ? { ...item, attempts: item.attempts + 1, nextAttemptAt, lastErrorCode: errorCode ?? null }
      : item
  )));
}

export function markTrainingSessionTerminal(ownerId, clientSessionId, errorCode) {
  return updateEntries(ownerId, (entries) => entries.map((item) => (
    item.clientSessionId === clientSessionId
      ? { ...item, attempts: item.attempts + 1, status: 'terminal', lastErrorCode: errorCode ?? null }
      : item
  )));
}

// Einen fehlgeschlagenen Eintrag erneut versuchen (z. B. nach Nutzeraktion).
export function resetTrainingSessionQueueEntry(ownerId, clientSessionId) {
  return updateEntries(ownerId, (entries) => entries.map((item) => (
    item.clientSessionId === clientSessionId
      ? { ...item, status: 'pending', nextAttemptAt: null }
      : item
  )));
}

export async function purgeTrainingSessionQueue(ownerId) {
  if (!isValidOwnerId(ownerId)) return;
  await writeChain;
  try {
    await AsyncStorage.removeItem(storageKey(ownerId));
  } finally {
    emit(ownerId);
  }
}

export function subscribeTrainingSessionQueue(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  return () => listeners.delete(listener);
}
