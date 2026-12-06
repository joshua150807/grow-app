import { describe, expect, it } from 'vitest';
import { getPeriodRange } from '../src/modules/profileStatistics/periodRange.js';

const BERLIN = 'Europe/Berlin';

describe('statistics period range', () => {
  it('starts weeks on Monday and ends them on Sunday', () => {
    // Tuesday, 1 December 2026, 10:00 in Berlin.
    const range = getPeriodRange(new Date('2026-12-01T09:00:00Z'), BERLIN, 'week');
    expect(range.startKey).toBe('2026-11-30');
    expect(range.endKey).toBe('2026-12-06');
    expect(range.lastElapsedKey).toBe('2026-12-01');
    expect(range.isCurrent).toBe(true);
  });

  it('treats Sunday as the last day of the week', () => {
    const range = getPeriodRange(new Date('2026-11-29T12:00:00Z'), BERLIN, 'week');
    expect(range.startKey).toBe('2026-11-23');
    expect(range.endKey).toBe('2026-11-29');
  });

  it('opens a past week via the anchor and marks it as not current', () => {
    const range = getPeriodRange(new Date('2026-12-01T09:00:00Z'), BERLIN, 'week', '2026-11-25');
    expect(range.startKey).toBe('2026-11-23');
    expect(range.endKey).toBe('2026-11-29');
    expect(range.lastElapsedKey).toBe('2026-11-29');
    expect(range.isCurrent).toBe(false);
  });

  it('handles weeks across a year boundary', () => {
    const range = getPeriodRange(new Date('2027-01-01T12:00:00Z'), BERLIN, 'week');
    expect(range.startKey).toBe('2026-12-28');
    expect(range.endKey).toBe('2027-01-03');
  });

  it('computes month bounds including February in leap years', () => {
    const leap = getPeriodRange(new Date('2028-02-10T12:00:00Z'), BERLIN, 'month');
    expect([leap.startKey, leap.endKey]).toEqual(['2028-02-01', '2028-02-29']);
    const regular = getPeriodRange(new Date('2026-12-01T09:00:00Z'), BERLIN, 'month', '2026-02-14');
    expect([regular.startKey, regular.endKey]).toEqual(['2026-02-01', '2026-02-28']);
  });

  it('computes year bounds', () => {
    const range = getPeriodRange(new Date('2026-12-01T09:00:00Z'), BERLIN, 'year');
    expect([range.startKey, range.endKey]).toEqual(['2026-01-01', '2026-12-31']);
    expect(range.lastElapsedKey).toBe('2026-12-01');
  });

  it('uses the local day of the user, not the UTC day', () => {
    // 23:30 UTC on 30 November is already 1 December in Berlin.
    const range = getPeriodRange(new Date('2026-11-30T23:30:00Z'), BERLIN, 'day');
    expect(range.startKey).toBe('2026-12-01');
    expect(range.startUtc).toEqual(new Date('2026-11-30T23:00:00Z'));
    expect(range.endExclusiveUtc).toEqual(new Date('2026-12-01T23:00:00Z'));
  });

  it('produces 23-hour and 25-hour days around daylight saving time changes', () => {
    const spring = getPeriodRange(new Date('2026-03-29T12:00:00Z'), BERLIN, 'day');
    expect(spring.endExclusiveUtc.getTime() - spring.startUtc.getTime()).toBe(23 * 3600_000);
    const autumn = getPeriodRange(new Date('2026-10-25T12:00:00Z'), BERLIN, 'day');
    expect(autumn.endExclusiveUtc.getTime() - autumn.startUtc.getTime()).toBe(25 * 3600_000);
  });

  it('clamps a future anchor to today', () => {
    const range = getPeriodRange(new Date('2026-12-01T09:00:00Z'), BERLIN, 'day', '2027-05-01');
    expect(range.startKey).toBe('2026-12-01');
  });

  it('lets "all" run from the earliest supported date until today', () => {
    const range = getPeriodRange(new Date('2026-12-01T09:00:00Z'), BERLIN, 'all', '2026-01-01');
    expect(range.startKey).toBe('2000-01-01');
    expect(range.endKey).toBe('2026-12-01');
    expect(range.isCurrent).toBe(true);
  });

  it('provides a trailing 28-day window ending today for ranking', () => {
    const range = getPeriodRange(new Date('2026-12-01T09:00:00Z'), BERLIN, 'year');
    expect(range.recentStartKey).toBe('2026-11-04');
    expect(range.tomorrowStartUtc).toEqual(new Date('2026-12-01T23:00:00Z'));
  });
});
