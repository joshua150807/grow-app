// Online/Offline-Zustand der App, rein in JS (keine native Dependency, OTA-sicher).
//
// Quellen:
// - createTrackedFetch(): jeder Request über Supabase/Profile-API meldet Erfolg
//   (irgendeine HTTP-Antwort = Netz da) oder Netzwerkfehler.
// - Health-Probe: solange offline, wird mit Backoff geprüft, ob das Netz zurück ist.
// - App-Fokus: beim Wechsel auf "active" wird sofort geprüft, falls offline.

import { isNetworkError } from './networkErrors.js';

const PROBE_DELAYS_MS = [3_000, 5_000, 10_000, 20_000, 30_000];
const PROBE_TIMEOUT_MS = 5_000;

let state = { isOffline: false, changedAt: 0 };
const listeners = new Set();
const writeBlockedListeners = new Set();

const config = {
  fetchImpl: null,
  healthUrl: null,
  headers: {},
  now: () => Date.now(),
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (id) => clearTimeout(id),
};

let probeTimer = null;
let probeAttempt = 0;
let probeInFlight = null;

function emit() {
  listeners.forEach((listener) => {
    try {
      listener(state);
    } catch {
      // Listener-Fehler dürfen den Zustand nicht blockieren.
    }
  });
}

function setOffline(isOffline) {
  if (state.isOffline === isOffline) return;
  state = { isOffline, changedAt: config.now() };
  emit();
}

function cancelProbe() {
  if (probeTimer !== null) {
    config.clearTimer(probeTimer);
    probeTimer = null;
  }
  probeAttempt = 0;
}

function scheduleProbe() {
  if (probeTimer !== null || !config.healthUrl || !config.fetchImpl) return;
  const delay = PROBE_DELAYS_MS[Math.min(probeAttempt, PROBE_DELAYS_MS.length - 1)];
  probeAttempt += 1;
  probeTimer = config.setTimer(() => {
    probeTimer = null;
    probeConnectivity().catch(() => {});
  }, delay);
}

export function getConnectivitySnapshot() {
  return state;
}

export function isOfflineNow() {
  return state.isOffline;
}

export function subscribeConnectivity(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Ein Tool hat offline eine Änderung abgelehnt → globaler Hinweis (OfflineBanner).
export function reportOfflineWriteBlocked() {
  writeBlockedListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // ignorieren
    }
  });
}

export function subscribeOfflineWriteBlocked(listener) {
  if (typeof listener !== 'function') return () => {};
  writeBlockedListeners.add(listener);
  return () => writeBlockedListeners.delete(listener);
}

export function reportNetworkFailure() {
  setOffline(true);
  scheduleProbe();
}

export function reportNetworkSuccess() {
  cancelProbe();
  setOffline(false);
}

export function probeConnectivity() {
  if (!config.healthUrl || !config.fetchImpl) return Promise.resolve(!state.isOffline);
  if (probeInFlight) return probeInFlight;

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timeoutId = controller ? config.setTimer(() => controller.abort(), PROBE_TIMEOUT_MS) : null;

  probeInFlight = (async () => {
    try {
      await config.fetchImpl(config.healthUrl, {
        method: 'GET',
        headers: config.headers,
        signal: controller?.signal,
      });
      // Jede HTTP-Antwort (auch 4xx/5xx) heißt: Netz ist erreichbar.
      reportNetworkSuccess();
      return true;
    } catch {
      setOffline(true);
      scheduleProbe();
      return false;
    } finally {
      if (timeoutId !== null) config.clearTimer(timeoutId);
      probeInFlight = null;
    }
  })();

  return probeInFlight;
}

export function createTrackedFetch(baseFetch) {
  return async function trackedFetch(...args) {
    try {
      const response = await baseFetch(...args);
      reportNetworkSuccess();
      return response;
    } catch (error) {
      // Bewusst abgebrochene Requests (AbortController) sind kein Offline-Signal.
      if (error?.name !== 'AbortError' && isNetworkError(error)) {
        reportNetworkFailure();
      }
      throw error;
    }
  };
}

export function startConnectivityMonitoring({
  appState,
  fetchImpl,
  healthUrl,
  headers = {},
} = {}) {
  config.fetchImpl = typeof fetchImpl === 'function' ? fetchImpl : null;
  config.healthUrl = typeof healthUrl === 'string' && healthUrl ? healthUrl : null;
  config.headers = headers;

  const subscription = appState?.addEventListener?.('change', (nextState) => {
    if (nextState === 'active' && state.isOffline) {
      cancelProbe();
      probeConnectivity().catch(() => {});
    }
  });

  return () => {
    subscription?.remove?.();
    cancelProbe();
  };
}

// Nur für Tests.
export function __resetConnectivityForTests(overrides = {}) {
  cancelProbe();
  probeInFlight = null;
  listeners.clear();
  writeBlockedListeners.clear();
  state = { isOffline: false, changedAt: 0 };
  config.fetchImpl = null;
  config.healthUrl = null;
  config.headers = {};
  Object.assign(config, overrides);
}
