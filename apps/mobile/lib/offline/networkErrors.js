// Einheitliche Erkennung von Netzwerkfehlern.
// Deckt ab: rohes fetch (RN: "Network request failed"), PostgREST-Fehlerobjekte
// (fetch-Fehler landen dort als message-String), Supabase Auth
// (AuthRetryableFetchError) und die Profile-API (PROFILE_API_NETWORK_ERROR).

const NETWORK_MESSAGE_PATTERNS = [
  'network request failed',
  'failed to fetch',
  'fetch failed',
  'network error',
  'networkerror',
  'the internet connection appears to be offline',
  'the network connection was lost',
  'load failed',
  'request timed out',
];

const NETWORK_ERROR_CODES = new Set([
  'PROFILE_API_NETWORK_ERROR',
  'OFFLINE',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'EAI_AGAIN',
]);

function messageOf(error) {
  if (!error) return '';
  if (typeof error === 'string') return error;
  return [error.message, error.details]
    .filter((part) => typeof part === 'string')
    .join(' ');
}

export function isNetworkError(error) {
  if (!error) return false;

  if (error.name === 'AuthRetryableFetchError') {
    // Status 0 = kein Response, 5xx = Server; offline ist nur der erste Fall sicher.
    return !error.status || error.status === 0;
  }

  if (typeof error.code === 'string' && NETWORK_ERROR_CODES.has(error.code)) {
    return true;
  }

  if (error.name === 'AbortError' || error.name === 'TimeoutError') {
    return true;
  }

  const message = messageOf(error).toLowerCase();
  if (!message) return false;
  return NETWORK_MESSAGE_PATTERNS.some((pattern) => message.includes(pattern));
}

export const OFFLINE_READ_MESSAGE = 'Du bist offline. Hier siehst du deinen zuletzt gespeicherten Stand.';
export const OFFLINE_WRITE_MESSAGE = 'Du bist offline. Änderungen sind wieder möglich, sobald du online bist.';

export function createOfflineError(message = OFFLINE_WRITE_MESSAGE) {
  const error = new Error(message);
  error.code = 'OFFLINE';
  return error;
}
