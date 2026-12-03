import { addLocalDays, dateKey, type LocalDate } from '../profileStats/timezone.js';
import { compareLocalDates, eachLocalDay, parseDateKey, type PeriodRange } from './periodRange.js';

export const BUCKET_KINDS = ['none', 'day', 'month', 'year'] as const;
export type BucketKind = (typeof BUCKET_KINDS)[number];

export type Bucket = {
  key: string;
  start: LocalDate;
  end: LocalDate;
  startKey: string;
  endKey: string;
  /** The bucket starts after today, so it cannot hold data yet. */
  future: boolean;
};

export type SeriesPoint = { key: string; start: string; end: string; value: number | null };

/** "All" uses month points for up to 24 months of history and year points beyond that. */
const MAX_MONTH_BUCKETS_FOR_ALL = 24;

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0, 12)).getUTCDate();
}

function makeBucket(key: string, start: LocalDate, end: LocalDate, today: LocalDate): Bucket {
  return {
    key,
    start,
    end,
    startKey: dateKey(start),
    endKey: dateKey(end),
    future: compareLocalDates(start, today) > 0,
  };
}

function monthBuckets(from: LocalDate, to: LocalDate, today: LocalDate): Bucket[] {
  const buckets: Bucket[] = [];
  let year = from.year;
  let month = from.month;
  while (year < to.year || (year === to.year && month <= to.month)) {
    const key = `${year}-${String(month).padStart(2, '0')}`;
    buckets.push(makeBucket(key, { year, month, day: 1 }, { year, month, day: lastDayOfMonth(year, month) }, today));
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return buckets;
}

function yearBuckets(from: LocalDate, to: LocalDate, today: LocalDate): Bucket[] {
  const buckets: Bucket[] = [];
  for (let year = from.year; year <= to.year; year += 1) {
    buckets.push(makeBucket(String(year), { year, month: 1, day: 1 }, { year, month: 12, day: 31 }, today));
  }
  return buckets;
}

export function buildBuckets(range: PeriodRange, firstEntryKey: string | null): { kind: BucketKind; buckets: Bucket[] } {
  switch (range.period) {
    case 'day':
      return { kind: 'none', buckets: [] };
    case 'week':
    case 'month':
      return {
        kind: 'day',
        buckets: [...eachLocalDay(range.start, range.end)].map((day) => makeBucket(dateKey(day), day, day, range.today)),
      };
    case 'year':
      return { kind: 'month', buckets: monthBuckets(range.start, range.end, range.today) };
    case 'all': {
      const from = firstEntryKey ? parseDateKey(firstEntryKey) : range.today;
      const months = (range.today.year - from.year) * 12 + (range.today.month - from.month) + 1;
      return months <= MAX_MONTH_BUCKETS_FOR_ALL
        ? { kind: 'month', buckets: monthBuckets(from, range.today, range.today) }
        : { kind: 'year', buckets: yearBuckets(from, range.today, range.today) };
    }
  }
}

function bucketKeyFor(kind: BucketKind, dayKey: string): string {
  if (kind === 'month') return dayKey.slice(0, 7);
  if (kind === 'year') return dayKey.slice(0, 4);
  return dayKey;
}

/**
 * Builds series points from daily values.
 * - `sum`: values are added per bucket; elapsed buckets without data are 0 (e.g. kilometres, trainings).
 * - `average`: average over the days that have a value; buckets without measurements are `null` (e.g. steps).
 * Buckets that start in the future are always `null`.
 */
export function buildSeries(
  kind: BucketKind,
  buckets: Bucket[],
  daily: Map<string, number>,
  aggregate: 'sum' | 'average',
  todayKey: string,
): SeriesPoint[] {
  const sums = new Map<string, number>();
  const counts = new Map<string, number>();
  for (const [dayKey, value] of daily) {
    if (dayKey > todayKey) continue;
    const key = bucketKeyFor(kind, dayKey);
    sums.set(key, (sums.get(key) ?? 0) + value);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return buckets.map((bucket) => {
    let value: number | null;
    if (bucket.future) {
      value = null;
    } else if (aggregate === 'sum') {
      value = Math.round((sums.get(bucket.key) ?? 0) * 10) / 10;
    } else {
      const count = counts.get(bucket.key) ?? 0;
      value = count > 0 ? Math.round((sums.get(bucket.key) ?? 0) / count) : null;
    }
    return { key: bucket.key, start: bucket.startKey, end: bucket.endKey, value };
  });
}

/** Number of elapsed days in the range (from its start, or the first entry for "all", until today). */
export function elapsedDays(range: PeriodRange, firstEntryKey: string | null): number {
  const start = range.period === 'all' ? (firstEntryKey ? parseDateKey(firstEntryKey) : range.today) : range.start;
  if (compareLocalDates(start, range.lastElapsed) > 0) return 0;
  let count = 0;
  for (let day = start; compareLocalDates(day, range.lastElapsed) <= 0; day = addLocalDays(day, 1)) count += 1;
  return count;
}
