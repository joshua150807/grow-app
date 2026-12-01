import { describe, expect, it } from 'vitest';
import { buildBuckets, buildSeries, elapsedDays } from '../src/modules/profileStatistics/buckets.js';
import { getPeriodRange } from '../src/modules/profileStatistics/periodRange.js';

// Tuesday, 1 December 2026, 10:00 in Berlin.
const NOW = new Date('2026-12-01T09:00:00Z');
const range = (period: 'day' | 'week' | 'month' | 'year' | 'all', anchor?: string) =>
  getPeriodRange(NOW, 'Europe/Berlin', period, anchor);

describe('statistics buckets', () => {
  it('has no series for a single day', () => {
    expect(buildBuckets(range('day'), null)).toEqual({ kind: 'none', buckets: [] });
  });

  it('uses one point per day for week and month, marking future days', () => {
    const { kind, buckets } = buildBuckets(range('week'), null);
    expect(kind).toBe('day');
    expect(buckets.map((bucket) => bucket.key)).toEqual([
      '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06',
    ]);
    expect(buckets.map((bucket) => bucket.future)).toEqual([false, false, true, true, true, true, true]);
    expect(buildBuckets(range('month', '2026-02-10'), null).buckets).toHaveLength(28);
  });

  it('uses one point per month for a year', () => {
    const { kind, buckets } = buildBuckets(range('year'), null);
    expect(kind).toBe('month');
    expect(buckets).toHaveLength(12);
    expect(buckets[11]).toMatchObject({ key: '2026-12', startKey: '2026-12-01', endKey: '2026-12-31', future: false });
  });

  it('uses months for up to 24 months of history and years beyond that', () => {
    const short = buildBuckets(range('all'), '2025-01-15');
    expect(short.kind).toBe('month');
    expect(short.buckets[0].key).toBe('2025-01');
    expect(short.buckets).toHaveLength(24);

    const long = buildBuckets(range('all'), '2024-11-30');
    expect(long.kind).toBe('year');
    expect(long.buckets.map((bucket) => bucket.key)).toEqual(['2024', '2025', '2026']);
  });

  it('sums daily values with 0 for empty elapsed buckets and null for future buckets', () => {
    const { kind, buckets } = buildBuckets(range('week'), null);
    const daily = new Map([['2026-11-30', 2], ['2026-12-03', 5]]);
    const points = buildSeries(kind, buckets, daily, 'sum', '2026-12-01');
    expect(points.map((point) => point.value)).toEqual([2, 0, null, null, null, null, null]);
  });

  it('averages measured days only and keeps unmeasured buckets as null', () => {
    const { kind, buckets } = buildBuckets(range('year'), null);
    const daily = new Map([['2026-11-01', 8000], ['2026-11-02', 10000], ['2026-12-01', 4000]]);
    const points = buildSeries(kind, buckets, daily, 'average', '2026-12-01');
    expect(points[9].value).toBeNull();
    expect(points[10].value).toBe(9000);
    expect(points[11].value).toBe(4000);
  });

  it('counts elapsed days of the range', () => {
    expect(elapsedDays(range('week'), null)).toBe(2);
    expect(elapsedDays(range('week', '2026-11-25'), null)).toBe(7);
    expect(elapsedDays(range('all'), '2026-11-22')).toBe(10);
    expect(elapsedDays(range('all'), null)).toBe(1);
  });
});
