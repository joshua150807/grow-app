import { NativeModules, TurboModuleRegistry } from 'react-native';

/**
 * Crash reporting with Sentry (EU region, org grow-21, project react-native).
 *
 * - The DSN is public by design (it only allows sending events). EXPO_PUBLIC_SENTRY_DSN can
 *   override it, e.g. for a separate test project.
 * - Builds without the native RNSentry module (TestFlight 1.0.11 (52) and older) receive OTA
 *   updates with this code too: there Sentry is not loaded at all, nothing changes.
 * - Privacy: no personal data. Only the pseudonymous Supabase user id is attached; no names,
 *   e-mails, IP addresses, screenshots, view hierarchies, console logs, request bodies or URL
 *   query strings (signed storage URLs).
 */
export const DEFAULT_SENTRY_DSN =
  'https://887f62c18381bb9ed992ed8d089cb80d@o4512572864200704.ingest.de.sentry.io/4512572873834576';

let sentryModule = null;
let initialized = false;

export function getSentryDsn(env = process.env) {
  const fromEnv = typeof env?.EXPO_PUBLIC_SENTRY_DSN === 'string' ? env.EXPO_PUBLIC_SENTRY_DSN.trim() : '';
  return fromEnv || DEFAULT_SENTRY_DSN;
}

export function hasNativeSentry(registry = TurboModuleRegistry, nativeModules = NativeModules) {
  try {
    return Boolean(registry?.get?.('RNSentry') ?? nativeModules?.RNSentry);
  } catch {
    return false;
  }
}

/** Drops query strings and fragments: signed upload/download URLs carry credentials. */
export function stripUrlQuery(url) {
  if (typeof url !== 'string') return url;
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

export function scrubBreadcrumb(breadcrumb) {
  if (!breadcrumb) return null;
  // Console output and typed text can contain messages, names or answers.
  if (breadcrumb.category === 'console' || breadcrumb.category === 'ui.input') return null;
  if (breadcrumb.data && typeof breadcrumb.data.url === 'string') {
    return { ...breadcrumb, data: { ...breadcrumb.data, url: stripUrlQuery(breadcrumb.data.url) } };
  }
  return breadcrumb;
}

export function scrubEvent(event) {
  if (!event) return null;
  const next = { ...event };
  if (next.user) next.user = next.user.id ? { id: next.user.id } : undefined;
  if (next.request) {
    next.request = { method: next.request.method, url: stripUrlQuery(next.request.url) };
  }
  if (Array.isArray(next.breadcrumbs)) {
    next.breadcrumbs = next.breadcrumbs.map(scrubBreadcrumb).filter(Boolean);
  }
  return next;
}

function currentChannel() {
  try {
    // eslint-disable-next-line global-require
    const Updates = require('expo-updates');
    return Updates?.channel || 'unknown';
  } catch {
    return 'unknown';
  }
}

export function buildSentryOptions({ dsn = getSentryDsn(), environment = currentChannel() } = {}) {
  return {
    dsn,
    environment,
    sendDefaultPii: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    enableAutoPerformanceTracing: false,
    tracesSampleRate: 0,
    maxBreadcrumbs: 50,
    beforeBreadcrumb: scrubBreadcrumb,
    beforeSend: scrubEvent,
  };
}

/** Called once at app start. Returns true when Sentry runs. */
export function initSentry({ isDev = typeof __DEV__ !== 'undefined' && __DEV__, nativeAvailable = hasNativeSentry(), load } = {}) {
  if (initialized) return true;
  if (isDev || !nativeAvailable) return false;
  try {
    // eslint-disable-next-line global-require
    sentryModule = load ? load() : require('@sentry/react-native');
    sentryModule.init(buildSentryOptions());
    initialized = true;
  } catch {
    sentryModule = null;
    initialized = false;
  }
  return initialized;
}

export function setSentryUser(userId) {
  if (!initialized || !sentryModule) return;
  try {
    sentryModule.setUser(userId ? { id: String(userId) } : null);
  } catch {
    // never let reporting break the app
  }
}

export function captureError(error, context = {}) {
  if (!initialized || !sentryModule) return;
  try {
    sentryModule.captureException(error, context.componentStack
      ? { contexts: { react: { componentStack: String(context.componentStack) } } }
      : undefined);
  } catch {
    // never let reporting break the app
  }
}
