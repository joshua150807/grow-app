import { requestApiV1 } from '../../../services/apiClient';

/** Admin analytics V2 (/v1/admin/analytics): overview, tool ranking, one tool with its users. */

export const ANALYTICS_RANGES = [
  { key: '7', label: '7 Tage' },
  { key: '30', label: '30 Tage' },
  { key: '90', label: '90 Tage' },
  { key: 'all', label: 'Gesamt' },
];

const num = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};
const numOrNull = (value) => (value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value));
const text = (value) => (typeof value === 'string' && value.trim() ? value : null);
const UNITS = new Set(['count', 'km', 'minutes']);

export function normalizeMetric(raw) {
  if (!raw || typeof raw.key !== 'string') return null;
  return {
    key: raw.key,
    label: text(raw.label) ?? raw.key,
    unit: UNITS.has(raw.unit) ? raw.unit : 'count',
    snapshot: raw.snapshot === true,
    value: numOrNull(raw.value),
  };
}

export function normalizeTrend(list) {
  return (Array.isArray(list) ? list : [])
    .filter((point) => typeof point?.date === 'string')
    .map((point) => ({ date: point.date, activeUsers: num(point.active_users), opens: num(point.opens) }));
}

export function normalizeToolItem(raw) {
  if (!raw || typeof raw.tool_id !== 'string') return null;
  return {
    toolId: raw.tool_id,
    title: text(raw.title) ?? raw.tool_id,
    kind: raw.kind === 'area' ? 'area' : 'tool',
    opens: num(raw.opens),
    users: num(raw.users),
    totalSeconds: num(raw.total_seconds),
    averageSeconds: num(raw.average_seconds),
    lastOpenedAt: text(raw.last_opened_at),
    metrics: (Array.isArray(raw.metrics) ? raw.metrics : []).map(normalizeMetric).filter(Boolean),
    note: text(raw.note),
  };
}

export function normalizeOverview(payload) {
  const users = payload?.users ?? {};
  const social = payload?.social ?? {};
  return {
    users: {
      total: num(users.total),
      newInRange: numOrNull(users.new_in_range),
      activeToday: num(users.active_today),
      active7d: num(users.active_7d),
      active30d: num(users.active_30d),
    },
    trend: normalizeTrend(payload?.trend),
    social: {
      openReports: numOrNull(social.open_reports),
      moderationQueue: numOrNull(social.moderation_queue),
      posts: numOrNull(social.posts),
      stories: numOrNull(social.stories),
      comments: numOrNull(social.comments),
    },
  };
}

export function normalizeToolDetail(payload) {
  const tool = normalizeToolItem(payload?.tool);
  const users = (Array.isArray(payload?.users) ? payload.users : [])
    .filter((user) => typeof user?.user_id === 'string')
    .map((user) => ({
      userId: user.user_id,
      username: text(user.username),
      opens: num(user.opens),
      totalSeconds: num(user.total_seconds),
      lastOpenedAt: text(user.last_opened_at),
      metrics: Object.fromEntries(Object.entries(user.metrics ?? {}).map(([key, value]) => [key, num(value)])),
    }));
  return {
    tool,
    trend: normalizeTrend(payload?.trend),
    users,
    nextOffset: Number.isInteger(payload?.next_offset) ? payload.next_offset : null,
  };
}

export function loadAnalyticsOverview(range = '30') {
  return requestApiV1('/v1/admin/analytics/overview', { query: { range } }, normalizeOverview);
}

export function loadToolRanking(range = '30') {
  return requestApiV1('/v1/admin/analytics/tools', { query: { range } }, (payload) =>
    (Array.isArray(payload?.tools) ? payload.tools : []).map(normalizeToolItem).filter(Boolean));
}

export function loadToolDetail(toolId, { range = '30', offset = 0 } = {}) {
  return requestApiV1(`/v1/admin/analytics/tools/${encodeURIComponent(toolId)}`, { query: { range, offset } }, normalizeToolDetail);
}

/** "1,5 Std", "12 Min", "40 s" */
export function formatDuration(totalSeconds) {
  const seconds = Math.round(num(totalSeconds));
  if (seconds <= 0) return '0 Min';
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes.toLocaleString('de-DE')} Min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours.toLocaleString('de-DE')} Std ${rest} Min` : `${hours.toLocaleString('de-DE')} Std`;
}

export function formatMetricValue(metric, value = metric?.value) {
  if (value === null || value === undefined) return '–';
  if (metric?.unit === 'km') return `${Number(value).toLocaleString('de-DE', { maximumFractionDigits: 1 })} km`;
  if (metric?.unit === 'minutes') return formatDuration(Number(value) * 60);
  return Number(value).toLocaleString('de-DE');
}
