// Zentraler Tool-Cache.
//
// Lesen/Schreiben bleibt synchron im Speicher (wie bisher). Zusätzlich wird der
// Cache pro Nutzer in AsyncStorage persistiert, damit Tools offline den
// zuletzt synchronisierten Stand zeigen können.
//
// - Ein AsyncStorage-Eintrag pro Key (Android: ~2 MB Limit pro Eintrag).
// - Strikt pro userId getrennt: activatePreloadedToolOwner() leert den Speicher
//   beim Nutzerwechsel und lädt den Stand des neuen Nutzers.
// - purgePersistedToolCache() löscht beim Abmelden alles des Nutzers.

import AsyncStorage from '@react-native-async-storage/async-storage';

import { logger } from './logger';

const STORAGE_PREFIX = 'grow.toolCache.v1';
const ENTRY_VERSION = 1;
const PERSIST_DELAY_MS = 400;
const MAX_ENTRY_CHARS = 1_500_000;

const preloadedToolData = new Map();
const savedAtByKey = new Map();
const dirtyKeys = new Set();
const removedKeys = new Set();

let storage = AsyncStorage;
let now = () => Date.now();
let activeOwnerId = null;
let activationSequence = 0;
let persistTimer = null;
let persistChain = Promise.resolve();

function isValidOwnerId(ownerId) {
  return typeof ownerId === 'string' && ownerId.length > 0 && ownerId.trim() === ownerId;
}

// Flüchtige Zwischenstände (z. B. laufende Habit-Toggles) nicht persistieren:
// Nach einem App-Neustart wären sie veraltet und würden falsch angewendet.
function isPersistableKey(key) {
  return typeof key === 'string' && !key.endsWith(':pending');
}

function ownerPrefix(ownerId) {
  return `${STORAGE_PREFIX}:${ownerId}:`;
}

function storageKeyFor(ownerId, key) {
  return `${ownerPrefix(ownerId)}${encodeURIComponent(key)}`;
}

function cancelPersistTimer() {
  if (persistTimer !== null) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
}

function schedulePersist() {
  if (persistTimer !== null) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    flushPreloadedToolPersistence().catch(() => {});
  }, PERSIST_DELAY_MS);
}

function serializeEntry(key, data, savedAt) {
  try {
    const raw = JSON.stringify({ v: ENTRY_VERSION, savedAt, data: data === undefined ? null : data });
    if (raw.length > MAX_ENTRY_CHARS) {
      logger.warn('[ToolCache] Entry too large to persist:', key);
      return null;
    }
    return raw;
  } catch {
    logger.warn('[ToolCache] Entry not serializable:', key);
    return null;
  }
}

export function getPreloadedToolData(key) {
  if (!key) return null;
  return preloadedToolData.has(key) ? preloadedToolData.get(key) : null;
}

export function getPreloadedToolSavedAt(key) {
  if (!key) return null;
  return savedAtByKey.get(key) ?? null;
}

export function setPreloadedToolData(key, data) {
  if (!key) return;
  preloadedToolData.set(key, data);
  savedAtByKey.set(key, now());

  if (activeOwnerId && isPersistableKey(key)) {
    removedKeys.delete(key);
    dirtyKeys.add(key);
    schedulePersist();
  }
}

export function clearPreloadedToolData(key) {
  if (!key) return;
  preloadedToolData.delete(key);
  savedAtByKey.delete(key);

  if (activeOwnerId && isPersistableKey(key)) {
    dirtyKeys.delete(key);
    removedKeys.add(key);
    schedulePersist();
  }
}

export function clearAllPreloadedToolData() {
  cancelPersistTimer();
  preloadedToolData.clear();
  savedAtByKey.clear();
  dirtyKeys.clear();
  removedKeys.clear();
}

export function getActivePreloadedToolOwner() {
  return activeOwnerId;
}

// Schreibt ausstehende Änderungen sofort. Der Snapshot wird synchron gezogen,
// danach darf der Speicher (z. B. beim Nutzerwechsel) geleert werden.
export function flushPreloadedToolPersistence() {
  cancelPersistTimer();
  const ownerId = activeOwnerId;

  if (!ownerId || (dirtyKeys.size === 0 && removedKeys.size === 0)) {
    dirtyKeys.clear();
    removedKeys.clear();
    return persistChain;
  }

  const pairs = [];
  dirtyKeys.forEach((key) => {
    const raw = serializeEntry(key, preloadedToolData.get(key), savedAtByKey.get(key) ?? now());
    if (raw !== null) pairs.push([storageKeyFor(ownerId, key), raw]);
  });
  const removals = [...removedKeys].map((key) => storageKeyFor(ownerId, key));
  dirtyKeys.clear();
  removedKeys.clear();

  persistChain = persistChain
    .then(async () => {
      if (pairs.length) await storage.multiSet(pairs);
      if (removals.length) await storage.multiRemove(removals);
    })
    .catch((error) => {
      logger.warn('[ToolCache] Persist failed:', error?.message ?? error);
    });

  return persistChain;
}

// Setzt den aktiven Nutzer des Caches und lädt dessen gespeicherten Stand.
// Muss abgeschlossen sein, bevor Tool-Screens rendern.
export async function activatePreloadedToolOwner(ownerId) {
  const nextOwnerId = isValidOwnerId(ownerId) ? ownerId : null;
  if (nextOwnerId === activeOwnerId) return;

  flushPreloadedToolPersistence();
  const sequence = ++activationSequence;

  activeOwnerId = nextOwnerId;
  preloadedToolData.clear();
  savedAtByKey.clear();
  dirtyKeys.clear();
  removedKeys.clear();

  if (!nextOwnerId) return;

  try {
    await persistChain;
    const prefix = ownerPrefix(nextOwnerId);
    const keys = (await storage.getAllKeys()).filter((key) => key.startsWith(prefix));
    const entries = keys.length ? await storage.multiGet(keys) : [];

    if (sequence !== activationSequence) return;

    entries.forEach(([storageKey, raw]) => {
      if (!raw) return;
      let key;
      try {
        key = decodeURIComponent(storageKey.slice(prefix.length));
      } catch {
        return;
      }
      // Während des Ladens neu gesetzte Daten sind aktueller.
      if (!key || preloadedToolData.has(key)) return;

      try {
        const entry = JSON.parse(raw);
        if (entry?.v !== ENTRY_VERSION) return;
        preloadedToolData.set(key, entry.data);
        savedAtByKey.set(key, Number(entry.savedAt) || null);
      } catch {
        // Defekte Einträge ignorieren; sie werden beim nächsten Speichern ersetzt.
      }
    });
  } catch (error) {
    logger.warn('[ToolCache] Hydration failed:', error?.message ?? error);
  }
}

// Löscht den persistierten Cache eines Nutzers (z. B. beim Abmelden).
export async function purgePersistedToolCache(ownerId) {
  if (!isValidOwnerId(ownerId)) return;

  if (ownerId === activeOwnerId) {
    clearAllPreloadedToolData();
  }

  try {
    await persistChain;
    const prefix = ownerPrefix(ownerId);
    const keys = (await storage.getAllKeys()).filter((key) => key.startsWith(prefix));
    if (keys.length) await storage.multiRemove(keys);
  } catch (error) {
    logger.warn('[ToolCache] Purge failed:', error?.message ?? error);
  }
}

// Nur für Tests.
export function __resetPreloadedToolsForTests({ storage: nextStorage, now: nextNow } = {}) {
  cancelPersistTimer();
  preloadedToolData.clear();
  savedAtByKey.clear();
  dirtyKeys.clear();
  removedKeys.clear();
  activeOwnerId = null;
  activationSequence += 1;
  persistChain = Promise.resolve();
  storage = nextStorage ?? AsyncStorage;
  now = nextNow ?? (() => Date.now());
}
