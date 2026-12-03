import { getDeviceTimeZone } from '../../profile/services/profileStats';
import { isProfileApiV1Enabled, ProfileApiError, requestProfileV1 } from '../../profile/services/profiles';
import { STATISTICS_PERIOD_KEYS } from '../statisticsLabels';

// Tool ids this app version can display. Unknown ids from a newer backend are ignored, so the backend can
// grow without breaking builds that receive the update over EAS.
export const KNOWN_OVERVIEW_TOOLS = ['training', 'running', 'todo', 'habits', 'steps', 'journal', 'goals', 'planner', 'notes', 'leitfragen'];

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function invalid(detail) {
  return new ProfileApiError(`Statistics API returned an invalid response (${detail}).`, {
    code: 'PROFILE_API_INVALID_RESPONSE',
  });
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function count(value, field) {
  if (!Number.isInteger(value) || value < 0) throw invalid(field);
  return value;
}

function nullableCount(value, field) {
  return value === null || value === undefined ? null : count(value, field);
}

function nullableNumber(value, field) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw invalid(field);
  return value;
}

function dateKey(value, field) {
  if (typeof value !== 'string' || !DATE_KEY.test(value)) throw invalid(field);
  return value;
}

function normalizeTool(entry) {
  if (!isObject(entry) || !KNOWN_OVERVIEW_TOOLS.includes(entry.id)) return null;
  return {
    id: entry.id,
    value: nullableNumber(entry.value, `${entry.id}.value`),
    total: nullableCount(entry.total, `${entry.id}.total`),
    unit: typeof entry.unit === 'string' ? entry.unit : null,
    sample_days: nullableCount(entry.sample_days, `${entry.id}.sample_days`),
    has_data: entry.has_data === true,
    rank: Number.isInteger(entry.rank) && entry.rank > 0 ? entry.rank : Number.MAX_SAFE_INTEGER,
  };
}

function normalizePoints(points) {
  if (!isObject(points)) throw invalid('points');
  const bySource = Array.isArray(points.by_source)
    ? points.by_source
      .filter((entry) => isObject(entry) && typeof entry.source === 'string')
      .map((entry) => ({ source: entry.source, points: count(entry.points, 'points.by_source') }))
    : null;
  return {
    balance: count(points.balance, 'points.balance'),
    // Older backends only send the balance; treat the period values as unknown then.
    earned_in_period: nullableCount(points.earned_in_period, 'points.earned_in_period'),
    spent_in_period: nullableCount(points.spent_in_period, 'points.spent_in_period'),
    by_source: bySource,
  };
}

export function normalizeStatisticsOverview(payload) {
  const statistics = payload?.statistics;
  if (!isObject(statistics)) throw invalid('statistics');
  if (!STATISTICS_PERIOD_KEYS.includes(statistics.period)) throw invalid('period');
  const { range, app } = statistics;
  if (!isObject(range) || typeof range.is_current !== 'boolean') throw invalid('range');
  if (!isObject(app) || !isObject(app.activity) || !isObject(app.feed) || !isObject(app.feedback)) throw invalid('app');
  if (!Array.isArray(statistics.tools)) throw invalid('tools');

  return {
    period: statistics.period,
    range: { start: dateKey(range.start, 'range.start'), end: dateKey(range.end, 'range.end'), is_current: range.is_current },
    first_entry_date: statistics.first_entry_date === null ? null : dateKey(statistics.first_entry_date, 'first_entry_date'),
    tools: statistics.tools.map(normalizeTool).filter(Boolean).sort((a, b) => a.rank - b.rank),
    app: {
      activity: {
        current_streak: count(app.activity.current_streak, 'activity.current_streak'),
        longest_streak: count(app.activity.longest_streak, 'activity.longest_streak'),
        streak_at_period_end: count(app.activity.streak_at_period_end, 'activity.streak_at_period_end'),
        active_days: count(app.activity.active_days, 'activity.active_days'),
      },
      points: normalizePoints(app.points),
      feed: { saved: count(app.feed.saved, 'feed.saved'), rated: nullableCount(app.feed.rated, 'feed.rated') },
      feedback: { submitted: nullableCount(app.feedback.submitted, 'feedback.submitted') },
    },
  };
}

export function buildStatisticsQuery({ period, anchor, timeZone }) {
  const params = [`timezone=${encodeURIComponent(timeZone)}`, `period=${encodeURIComponent(period)}`];
  if (anchor) params.push(`anchor=${encodeURIComponent(anchor)}`);
  return params.join('&');
}

export async function getStatisticsOverview({ period, anchor = null, timeZone = getDeviceTimeZone() }) {
  if (!isProfileApiV1Enabled()) {
    throw new ProfileApiError('Profile API V1 is disabled.', { code: 'PROFILE_API_V1_DISABLED' });
  }
  return requestProfileV1(
    `/v1/profile/me/statistics?${buildStatisticsQuery({ period, anchor, timeZone })}`,
    { method: 'GET' },
    normalizeStatisticsOverview,
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Tool details

export const DETAIL_TOOLS = [...KNOWN_OVERVIEW_TOOLS, 'activity', 'feed', 'points'];
const BUCKETS = ['none', 'day', 'month', 'year'];

function normalizePoint(point, index) {
  if (!isObject(point)) throw invalid(`series.points[${index}]`);
  return {
    key: typeof point.key === 'string' ? point.key : String(index),
    start: dateKey(point.start, 'series.start'),
    end: dateKey(point.end, 'series.end'),
    value: nullableNumber(point.value, 'series.value'),
  };
}

/** Validates the envelope; the tool-specific `data` is read defensively by the views (see detailAccess.js). */
export function normalizeToolStatistics(payload) {
  const statistics = payload?.statistics;
  if (!isObject(statistics)) throw invalid('statistics');
  if (!DETAIL_TOOLS.includes(statistics.tool)) throw invalid('tool');
  if (!STATISTICS_PERIOD_KEYS.includes(statistics.period)) throw invalid('period');
  const { range, series } = statistics;
  if (!isObject(range) || typeof range.is_current !== 'boolean') throw invalid('range');
  if (!isObject(series) || !BUCKETS.includes(series.bucket) || !Array.isArray(series.points)) throw invalid('series');
  if (!isObject(statistics.data)) throw invalid('data');

  return {
    tool: statistics.tool,
    period: statistics.period,
    range: { start: dateKey(range.start, 'range.start'), end: dateKey(range.end, 'range.end'), is_current: range.is_current },
    first_entry_date: statistics.first_entry_date === null ? null : dateKey(statistics.first_entry_date, 'first_entry_date'),
    available: statistics.available !== false,
    series: { bucket: series.bucket, points: series.points.map(normalizePoint) },
    data: statistics.data,
  };
}

export async function getToolStatistics({ tool, period, anchor = null, timeZone = getDeviceTimeZone() }) {
  if (!isProfileApiV1Enabled()) {
    throw new ProfileApiError('Profile API V1 is disabled.', { code: 'PROFILE_API_V1_DISABLED' });
  }
  if (!DETAIL_TOOLS.includes(tool)) {
    throw new ProfileApiError('Unknown statistics tool.', { code: 'STATISTICS_UNKNOWN_TOOL' });
  }
  return requestProfileV1(
    `/v1/profile/me/statistics/tools/${encodeURIComponent(tool)}?${buildStatisticsQuery({ period, anchor, timeZone })}`,
    { method: 'GET' },
    normalizeToolStatistics,
  );
}
