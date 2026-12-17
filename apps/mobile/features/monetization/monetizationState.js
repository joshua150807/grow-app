import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  DEFAULT_MONETIZATION_CONFIG,
  getMonetizationConfig,
  normalizeMonetizationConfig,
} from './services/monetizationApi';

// Gemeinsamer Monetarisierungs-Zustand (Werbung, Affiliate, Premium). Die letzte Antwort wird
// gespeichert, damit der Feed beim Start schon weiß, ob Werbe-Seeds eingeplant werden. Sie wird
// im Hintergrund aufgefrischt. Netzwerkfehler behalten den letzten Stand; ohne Stand ist alles aus.
const STORAGE_KEY = 'grow.monetization.config.v1';
const REFRESH_MIN_INTERVAL_MS = 60_000;

let current = DEFAULT_MONETIZATION_CONFIG;
let loadedFromStorage = false;
let storagePromise = null;
let inflight = null;
let lastRefreshAt = 0;
// Bumped on sign-out: answers to requests started before it are dropped.
let generation = 0;
const listeners = new Set();

function publish(next) {
  current = next;
  listeners.forEach((listener) => listener(next));
}

function persist(next) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
}

export function loadStoredMonetizationConfig() {
  if (loadedFromStorage) return storagePromise ?? Promise.resolve(current);
  loadedFromStorage = true;
  storagePromise = (async () => {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEY);
      // A server answer that arrived meanwhile wins over the stored start hint.
      if (stored && lastRefreshAt === 0) publish(normalizeMonetizationConfig(JSON.parse(stored)));
    } catch {
      // Storage is only a start hint.
    }
    return current;
  })();
  return storagePromise;
}

/** Asks the API (one request at a time). `force` skips the minimum interval (after a purchase). */
export function refreshMonetizationConfig({ force = false, request = getMonetizationConfig } = {}) {
  if (inflight) return inflight;
  if (!force && lastRefreshAt && Date.now() - lastRefreshAt < REFRESH_MIN_INTERVAL_MS) {
    return Promise.resolve(current);
  }
  const startedIn = generation;
  inflight = (async () => {
    try {
      const next = await request();
      if (startedIn !== generation) return current;
      lastRefreshAt = Date.now();
      publish(next);
      persist(next);
    } catch {
      // Keep the last known state (offline, server error, signed out).
    } finally {
      if (startedIn === generation) inflight = null;
    }
    return current;
  })();
  return inflight;
}

export function getMonetizationSnapshot() {
  return current;
}

/** Applies a Premium state the app learned itself (purchase, restore) until the next refresh. */
export function applyPremiumStatus(premium) {
  const active = premium?.active === true;
  const next = {
    ...current,
    ads: active ? { ...current.ads, enabled: false, admob: false, sponsored: false } : current.ads,
    premium: { ...current.premium, ...premium, active },
  };
  publish(next);
  persist(next);
}

/** Clears the cached state on sign-out so the next account starts from the server's answer. */
export function resetMonetizationState() {
  generation += 1;
  inflight = null;
  lastRefreshAt = 0;
  publish(DEFAULT_MONETIZATION_CONFIG);
  AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
}

export function useMonetization({ refresh = true } = {}) {
  const [value, setValue] = useState(current);

  useEffect(() => {
    listeners.add(setValue);
    setValue(current);
    void loadStoredMonetizationConfig();
    if (refresh) void refreshMonetizationConfig();
    return () => { listeners.delete(setValue); };
  }, [refresh]);

  return value;
}

/** Test helper. */
export function resetMonetizationStateForTests() {
  current = DEFAULT_MONETIZATION_CONFIG;
  loadedFromStorage = false;
  storagePromise = null;
  inflight = null;
  lastRefreshAt = 0;
  generation = 0;
  listeners.clear();
}
