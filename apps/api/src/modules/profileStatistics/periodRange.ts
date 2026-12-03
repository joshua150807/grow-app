import {
  addLocalDays,
  dateKey,
  localDateTimeToUtc,
  localDayOfWeek,
  localParts,
  type LocalDate,
} from '../profileStats/timezone.js';

export const STATISTICS_PERIODS = ['day', 'week', 'month', 'year', 'all'] as const;
export type StatisticsPeriod = (typeof STATISTICS_PERIODS)[number];

/** Earliest date the "all" period reaches back to. Real data never predates it. */
export const ALL_TIME_START: LocalDate = { year: 2000, month: 1, day: 1 };

export type PeriodRange = {
  period: StatisticsPeriod;
  today: LocalDate;
  todayKey: string;
  /** First local day of the period (inclusive). */
  start: LocalDate;
  startKey: string;
  /** Last local day of the period (inclusive). May lie in the future for the current period. */
  end: LocalDate;
  endKey: string;
  /** min(end, today): the last day that can already hold tracked data. */
  lastElapsed: LocalDate;
  lastElapsedKey: string;
  /** UTC instant of local midnight at the start of `start`. */
  startUtc: Date;
  /** UTC instant of local midnight after `end` (exclusive). */
  endExclusiveUtc: Date;
  /** First day after `end` as YYYY-MM-DD (exclusive bound for date columns). */
  endExclusiveKey: string;
  isCurrent: boolean;
  /** Start of the trailing 28-day window ending today, used for tool ranking. */
  recentStartKey: string;
  recentStartUtc: Date;
  tomorrowStartUtc: Date;
};

export function parseDateKey(value: string): LocalDate {
  const [year, month, day] = value.split('-').map(Number);
  return { year, month, day };
}

export function compareLocalDates(a: LocalDate, b: LocalDate): number {
  return dateKey(a).localeCompare(dateKey(b));
}

function minDate(a: LocalDate, b: LocalDate): LocalDate {
  return compareLocalDates(a, b) <= 0 ? a : b;
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0, 12)).getUTCDate();
}

function periodBounds(period: StatisticsPeriod, anchor: LocalDate, today: LocalDate): { start: LocalDate; end: LocalDate } {
  switch (period) {
    case 'day':
      return { start: anchor, end: anchor };
    case 'week': {
      const start = addLocalDays(anchor, -localDayOfWeek(anchor));
      return { start, end: addLocalDays(start, 6) };
    }
    case 'month':
      return {
        start: { year: anchor.year, month: anchor.month, day: 1 },
        end: { year: anchor.year, month: anchor.month, day: lastDayOfMonth(anchor.year, anchor.month) },
      };
    case 'year':
      return {
        start: { year: anchor.year, month: 1, day: 1 },
        end: { year: anchor.year, month: 12, day: 31 },
      };
    case 'all':
      return { start: ALL_TIME_START, end: today };
  }
}

export function getPeriodRange(
  now: Date,
  timeZone: string,
  period: StatisticsPeriod,
  anchorKey?: string,
): PeriodRange {
  const parts = localParts(now, timeZone);
  const today: LocalDate = { year: parts.year, month: parts.month, day: parts.day };
  const requested = anchorKey ? parseDateKey(anchorKey) : today;
  // A future anchor is clamped to today so clients cannot request periods that cannot hold data.
  const anchor = minDate(requested, today);
  const { start, end } = periodBounds(period, anchor, today);
  const endExclusive = addLocalDays(end, 1);
  const lastElapsed = minDate(end, today);
  const recentStart = addLocalDays(today, -27);
  const todayKey = dateKey(today);

  return {
    period,
    today,
    todayKey,
    start,
    startKey: dateKey(start),
    end,
    endKey: dateKey(end),
    lastElapsed,
    lastElapsedKey: dateKey(lastElapsed),
    startUtc: localDateTimeToUtc(start, timeZone),
    endExclusiveUtc: localDateTimeToUtc(endExclusive, timeZone),
    endExclusiveKey: dateKey(endExclusive),
    isCurrent: compareLocalDates(start, today) <= 0 && compareLocalDates(today, end) <= 0,
    recentStartKey: dateKey(recentStart),
    recentStartUtc: localDateTimeToUtc(recentStart, timeZone),
    tomorrowStartUtc: localDateTimeToUtc(addLocalDays(today, 1), timeZone),
  };
}

/** Iterates every local day from `from` to `to` (both inclusive). */
export function* eachLocalDay(from: LocalDate, to: LocalDate): Generator<LocalDate> {
  let current = from;
  while (compareLocalDates(current, to) <= 0) {
    yield current;
    current = addLocalDays(current, 1);
  }
}
