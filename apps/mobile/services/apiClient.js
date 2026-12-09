import { supabase } from './supabaseClient';

export class ApiError extends Error {
  constructor(message, { status = null, code = null, details = null, retryAfterSeconds = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function getApiBaseUrl(rawValue = process.env.EXPO_PUBLIC_API_URL) {
  const rawUrl = typeof rawValue === 'string' ? rawValue.trim() : '';

  if (!rawUrl) {
    throw new ApiError('API URL is not configured.', { code: 'API_URL_MISSING' });
  }

  try {
    const url = new URL(rawUrl);

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('Unsupported API URL protocol.');
    }

    return url.toString().replace(/\/+$/, '');
  } catch {
    throw new ApiError('API URL is invalid.', { code: 'API_URL_INVALID' });
  }
}

export function buildApiPath(path, query) {
  if (typeof path !== 'string' || !path.startsWith('/v1/')) {
    throw new ApiError('API path must start with /v1/.', { code: 'API_PATH_INVALID' });
  }

  if (!query || typeof query !== 'object') {
    return path;
  }

  const params = Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);

  return params.length ? `${path}?${params.join('&')}` : path;
}

function parseRetryAfter(response, payload) {
  const fromDetails = Number(payload?.error?.details?.retry_after_seconds);
  if (Number.isFinite(fromDetails) && fromDetails > 0) return fromDetails;

  const header = typeof response?.headers?.get === 'function' ? response.headers.get('retry-after') : null;
  const fromHeader = Number(header);
  return Number.isFinite(fromHeader) && fromHeader > 0 ? fromHeader : null;
}

async function readResponseJson(response) {
  const text = await response.text();

  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError('API returned invalid JSON.', {
      status: response.status,
      code: 'API_INVALID_JSON',
    });
  }
}

async function getAccessToken() {
  const {
    data: { session } = {},
    error,
  } = await supabase.auth.getSession();

  if (error) {
    throw new ApiError('API session could not be loaded.', { code: 'API_SESSION_ERROR' });
  }

  const accessToken = session?.access_token;

  if (!accessToken) {
    throw new ApiError('API session is missing.', { code: 'API_SESSION_MISSING' });
  }

  return accessToken;
}

/**
 * Generic authenticated request against the Grow backend (/v1).
 * Throws ApiError with the backend error code (e.g. RATE_LIMITED, NOT_FRIENDS).
 */
// React Native's fetch has no timeout on iOS (timeoutInterval 0): a connection that dies while
// the app is in the background kept requests (posting, saving) pending for many minutes. Callers
// that pass their own signal keep full control. Above the server's worst case for a media
// confirm (storage + moderation retries).
export const API_V1_TIMEOUT_MS = 90_000;

export async function requestApiV1(path, options = {}, normalizeResponse = (payload) => payload) {
  const { method = 'GET', body, query, headers, signal: callerSignal } = options;
  if (callerSignal) return sendApiV1(path, { method, body, query, headers, signal: callerSignal }, normalizeResponse);
  const timeoutController = typeof AbortController === 'function' ? new AbortController() : null;
  let timer;
  const timeout = new Promise((_resolve, reject) => {
    timer = setTimeout(() => {
      timeoutController?.abort();
      reject(new ApiError('API request timed out.', { code: 'API_NETWORK_ERROR' }));
    }, API_V1_TIMEOUT_MS);
  });
  try {
    return await Promise.race([
      sendApiV1(path, { method, body, query, headers, signal: timeoutController?.signal }, normalizeResponse),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function sendApiV1(path, { method, body, query, headers, signal }, normalizeResponse) {
  const baseUrl = getApiBaseUrl();
  const requestPath = buildApiPath(path, query);
  const accessToken = await getAccessToken();
  const hasBody = body !== undefined;

  let response;

  try {
    response = await fetch(`${baseUrl}${requestPath}`, {
      method,
      signal,
      headers: {
        Accept: 'application/json',
        ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
        Authorization: `Bearer ${accessToken}`,
      },
      ...(hasBody ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw error;
    }

    throw new ApiError('API request failed.', { code: 'API_NETWORK_ERROR' });
  }

  const payload = await readResponseJson(response);

  if (!response.ok) {
    throw new ApiError(payload?.error?.message || 'API request was rejected.', {
      status: response.status,
      code: payload?.error?.code ?? payload?.code ?? 'API_REQUEST_FAILED',
      details: payload?.error?.details ?? null,
      retryAfterSeconds: parseRetryAfter(response, payload),
    });
  }

  return normalizeResponse(payload);
}
