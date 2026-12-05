import {
  eventOverlapsDate,
  eventOverlapsMonth,
  getEventInterval,
  isValidDateString,
} from '../utils/plannerUtils';
import {
  clearPreloadedToolData,
  getPreloadedToolData,
  setPreloadedToolData,
} from '../../../../lib/preloadedTools';

// Der Speicher-Cache bleibt die schnelle Quelle. Zusätzlich wird jeder Tag/Monat
// im zentralen Tool-Cache pro Nutzer persistiert, damit der Planner offline
// den zuletzt geladenen Stand zeigen kann.
function persistedDayKey(ownerId, date) {
  return `planner:${ownerId}:day:${date}`;
}

function persistedMonthKey(ownerId, year, zeroBasedMonth) {
  return `planner:${ownerId}:month:${year}:${zeroBasedMonth}`;
}

const ownerCaches = new Map();

function isValidOwnerId(ownerId) {
  return typeof ownerId === 'string'
    && ownerId.length > 0
    && ownerId.trim() === ownerId;
}

function isValidMonth(year, zeroBasedMonth) {
  return Number.isInteger(year)
    && year >= 1
    && year <= 9999
    && Number.isInteger(zeroBasedMonth)
    && zeroBasedMonth >= 0
    && zeroBasedMonth <= 11;
}

function getOwnerCache(ownerId, { create = false } = {}) {
  if (!isValidOwnerId(ownerId)) return null;

  const existing = ownerCaches.get(ownerId);
  if (existing || !create) return existing ?? null;

  const cache = {
    days: new Map(),
    months: new Map(),
  };
  ownerCaches.set(ownerId, cache);
  return cache;
}

function monthKey(year, zeroBasedMonth) {
  return `${year}:${zeroBasedMonth}`;
}

export function getPlannerDayCache(ownerId, date) {
  if (!isValidDateString(date)) return null;
  const cache = getOwnerCache(ownerId);
  if (cache?.days.has(date)) return cache.days.get(date);
  if (!isValidOwnerId(ownerId)) return null;

  const persisted = getPreloadedToolData(persistedDayKey(ownerId, date));
  if (persisted == null) return null;
  getOwnerCache(ownerId, { create: true }).days.set(date, persisted);
  return persisted;
}

export function setPlannerDayCache(ownerId, date, data) {
  if (!isValidDateString(date)) return;
  const cache = getOwnerCache(ownerId, { create: true });
  if (!cache) return;
  cache.days.set(date, data);
  setPreloadedToolData(persistedDayKey(ownerId, date), data);
}

export function getPlannerMonthCache(ownerId, year, zeroBasedMonth) {
  if (!isValidMonth(year, zeroBasedMonth)) return null;
  const cache = getOwnerCache(ownerId);
  const key = monthKey(year, zeroBasedMonth);
  if (cache?.months.has(key)) return cache.months.get(key).data;
  if (!isValidOwnerId(ownerId)) return null;

  const persisted = getPreloadedToolData(persistedMonthKey(ownerId, year, zeroBasedMonth));
  if (persisted == null) return null;
  getOwnerCache(ownerId, { create: true }).months.set(key, { year, zeroBasedMonth, data: persisted });
  return persisted;
}

export function setPlannerMonthCache(ownerId, year, zeroBasedMonth, data) {
  if (!isValidMonth(year, zeroBasedMonth)) return;
  const cache = getOwnerCache(ownerId, { create: true });
  if (!cache) return;
  cache.months.set(monthKey(year, zeroBasedMonth), {
    year,
    zeroBasedMonth,
    data,
  });
  setPreloadedToolData(persistedMonthKey(ownerId, year, zeroBasedMonth), data);
}

export function clearPlannerOwnerCache(ownerId) {
  if (!isValidOwnerId(ownerId)) return;
  const cache = ownerCaches.get(ownerId);
  if (cache) {
    cache.days.forEach((_value, date) => clearPreloadedToolData(persistedDayKey(ownerId, date)));
    cache.months.forEach((entry) => {
      clearPreloadedToolData(persistedMonthKey(ownerId, entry.year, entry.zeroBasedMonth));
    });
  }
  ownerCaches.delete(ownerId);
}

export function invalidatePlannerEventCaches(ownerId, events) {
  const cache = getOwnerCache(ownerId);
  if (!cache) return;

  const candidates = (Array.isArray(events) ? events : [events])
    .filter(event => getEventInterval(event) !== null);
  if (candidates.length === 0) return;

  for (const date of cache.days.keys()) {
    if (candidates.some(event => eventOverlapsDate(event, date))) {
      cache.days.delete(date);
      clearPreloadedToolData(persistedDayKey(ownerId, date));
    }
  }

  for (const [key, entry] of cache.months.entries()) {
    if (candidates.some(event => eventOverlapsMonth(event, entry.year, entry.zeroBasedMonth))) {
      cache.months.delete(key);
      clearPreloadedToolData(persistedMonthKey(ownerId, entry.year, entry.zeroBasedMonth));
    }
  }
}
