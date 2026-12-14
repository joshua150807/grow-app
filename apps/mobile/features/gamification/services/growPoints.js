import { ApiError, requestApiV1 } from '../../../services/apiClient';
import { supabase } from '../../../services/supabaseClient';
import { emitGrowPointsAward, emitGrowPointsEvent } from './growPointsEvents';

// Grow Points werden vom Backend vergeben (/v1). Die App fällt auf die alten Supabase-Funktionen zurück, wenn
// das Backend nicht erreichbar ist (Netzwerk/5xx), die Route noch nicht kennt (404, ältere API) oder Grow Points
// V2 dort ausgeschaltet ist ('disabled'). Beide Wege teilen dieselben Regeln und Limits in der Datenbank,
// doppelte Punkte sind daher ausgeschlossen.

export const POINTS_PER_COIN_FALLBACK = 1000;

function isBackendUnavailable(error) {
  if (!(error instanceof ApiError)) return true;
  if (error.status === null || error.status === undefined) return true;
  return error.status === 404 || error.status >= 500;
}

function normalizeAward(payload) {
  const award = payload?.growPoints;
  if (!award || typeof award !== 'object') {
    return { awarded: false, points: 0, reason: 'invalid_response', hint: null };
  }
  const points = Number(award.points);
  return {
    awarded: award.awarded === true,
    points: Number.isFinite(points) && points > 0 ? Math.trunc(points) : 0,
    reason: typeof award.reason === 'string' ? award.reason : 'unknown',
    hint: typeof award.hint === 'string' ? award.hint : null,
  };
}

async function legacyVideoAward(videoId) {
  const { data: awarded, error } = await supabase.rpc('award_video_watch_point', {
    input_video_id: String(videoId),
  });
  if (error) throw error;
  if (awarded) emitGrowPointsEvent({ silent: true });
  return { awarded: Boolean(awarded), points: awarded ? 1 : 0, reason: awarded ? 'success' : 'already_awarded', hint: null };
}

/**
 * Meldet ein zu mindestens 80 % angeschautes Video. Rückgabe wie bisher: `{ awarded, reason }`.
 * `reason === 'already_awarded'` signalisiert dem Hook, dass er für dieses Video nicht erneut fragen soll.
 */
export async function awardVideoPoints(userId, videoId, { durationSeconds, watchedSeconds } = {}) {
  if (!userId || !videoId) {
    return { awarded: false, reason: 'missing_data' };
  }

  const duration = Number(durationSeconds);
  const watched = Number(watchedSeconds);
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(watched)) {
    return legacyVideoAward(videoId);
  }

  try {
    const award = await requestApiV1(
      '/v1/grow-points/video-watch',
      { method: 'POST', body: { videoId: String(videoId), durationSeconds: duration, watchedSeconds: Math.max(0, watched) } },
      normalizeAward,
    );
    if (award.reason === 'disabled') return legacyVideoAward(videoId);
    // Der Feed zeigt selbst ein „+1“. Hier nur den Kontostand aktualisieren.
    emitGrowPointsAward(award, { silent: true });
    if (award.awarded) return { awarded: true, reason: 'success', points: award.points };
    // Endgültige Gründe: nicht erneut versuchen. Vorübergehende (z. B. too_fast) dürfen später erneut fragen.
    const final = ['duplicate', 'daily_limit', 'video_not_found'].includes(award.reason);
    return { awarded: false, reason: final ? 'already_awarded' : award.reason };
  } catch (error) {
    if (isBackendUnavailable(error)) return legacyVideoAward(videoId);
    throw error;
  }
}

/** Nach erfolgreich gesendetem Feedback: Punkte beim Backend anfragen. Liefert true, wenn vergeben. */
async function legacyFeedbackAward(client) {
  const { data, error } = await client.rpc('award_feedback_points');
  if (error) throw error;
  if (data) emitGrowPointsEvent({ silent: true });
  return Boolean(data);
}

export async function awardFeedbackPoints({ client = supabase } = {}) {
  let award;
  try {
    award = await requestApiV1('/v1/grow-points/feedback', { method: 'POST', body: {} }, normalizeAward);
  } catch (error) {
    if (!isBackendUnavailable(error)) return false;
    return legacyFeedbackAward(client);
  }
  if (award.reason === 'disabled') return legacyFeedbackAward(client);
  emitGrowPointsAward(award, { silent: true });
  return award.awarded;
}

function toCount(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 0;
}

export function normalizeWallet(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new ApiError('Grow wallet returned an invalid response.', { code: 'GROW_WALLET_INVALID_RESPONSE' });
  }
  const pointsPerCoin = toCount(payload.pointsPerCoin) || POINTS_PER_COIN_FALLBACK;
  return {
    points: toCount(payload.points),
    pendingPoints: toCount(payload.pendingPoints),
    availablePoints: toCount(payload.availablePoints),
    coins: toCount(payload.coins),
    lifetimeCoins: toCount(payload.lifetimeCoins),
    pointsPerCoin,
    holdHours: toCount(payload.holdHours),
    convertibleCoins: toCount(payload.convertibleCoins),
    enabled: payload.enabled !== false,
    rules: Array.isArray(payload.rules)
      ? payload.rules
        .filter((rule) => rule && typeof rule.action === 'string')
        .map((rule) => ({
          action: rule.action,
          label: typeof rule.label === 'string' ? rule.label : rule.action,
          description: typeof rule.description === 'string' ? rule.description : '',
          points: toCount(rule.points),
          dailyPointsLimit: rule.dailyPointsLimit === null ? null : toCount(rule.dailyPointsLimit),
          todayPoints: toCount(rule.todayPoints),
        }))
      : [],
    recentAwards: Array.isArray(payload.recentAwards)
      ? payload.recentAwards
        .filter((award) => award && typeof award.reason === 'string')
        .map((award) => ({
          reason: award.reason,
          points: Number(award.points) || 0,
          refType: typeof award.refType === 'string' ? award.refType : null,
          refId: typeof award.refId === 'string' ? award.refId : null,
          createdAt: typeof award.createdAt === 'string' ? award.createdAt : null,
        }))
      : [],
  };
}

export async function getGrowWallet() {
  return requestApiV1('/v1/grow-points/me', { method: 'GET' }, normalizeWallet);
}

function createIdempotencyKey() {
  const random = Math.random().toString(36).slice(2, 12);
  return `convert-${Date.now().toString(36)}-${random}`;
}

/** Tauscht verfügbare Grow Points in Grow Coins. Wirft ApiError (z. B. INSUFFICIENT_GROW_POINTS). */
export async function convertGrowCoins(coins = 1, idempotencyKey = createIdempotencyKey()) {
  const count = Math.trunc(Number(coins));
  if (!Number.isFinite(count) || count < 1) {
    throw new ApiError('Invalid coin amount.', { code: 'GROW_COINS_INVALID_AMOUNT' });
  }
  const result = await requestApiV1(
    '/v1/grow-coins/convert',
    { method: 'POST', body: { coins: count, idempotencyKey } },
    (payload) => ({
      converted: payload?.converted === true,
      coins: toCount(payload?.coins),
      points: toCount(payload?.points),
      availablePoints: toCount(payload?.availablePoints),
    }),
  );
  emitGrowPointsEvent({ silent: true });
  return result;
}

const RECENT_AWARD_WINDOW_MS = 10 * 60 * 1000;
const announcedAwards = new Set();

/**
 * Für Aktionen, deren Antwort aus Kompatibilitätsgründen keine Punkte enthält (Training, Deep Work,
 * Bewertungen): schaut im Wallet nach einer frischen Vergabe zu dieser Referenz und zeigt sie an.
 * Fehler werden ignoriert – Punkte sind nie ein Grund, eine Aktion scheitern zu lassen.
 */
export async function announceRecentGrowPointsAward({ refType, refId, label } = {}) {
  if (!refType || !refId) return null;
  try {
    const wallet = await getGrowWallet();
    const now = Date.now();
    const match = wallet.recentAwards.find((award) => (
      award.refType === refType
      && award.refId === String(refId)
      && award.points > 0
      && (!award.createdAt || now - Date.parse(award.createdAt) < RECENT_AWARD_WINDOW_MS)
    ));
    if (match) {
      // Jede Vergabe nur einmal anzeigen (z. B. wenn eine Bewertung kurz danach geändert wird).
      const key = `${match.refType}:${match.refId}:${match.reason}:${match.createdAt ?? ''}`;
      if (announcedAwards.has(key)) return null;
      announcedAwards.add(key);
      emitGrowPointsEvent({ points: match.points, label });
      return match;
    }
    return null;
  } catch {
    return null;
  }
}
