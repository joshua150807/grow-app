import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { getPeriodRange } from '../src/modules/profileStatistics/periodRange.js';
import type {
  StatisticsRepository,
  StatisticsSourceData,
} from '../src/modules/profileStatistics/statisticsRepository.js';
import {
  calculateActivityStreaks,
  calculateHabitProgress,
  createStatisticsService,
} from '../src/modules/profileStatistics/statisticsService.js';

const user = { id: '11111111-1111-4111-8111-111111111111', email: 'u@example.com', role: 'authenticated' };
const verify: AuthTokenVerifier = async (token) => (token === 'valid' ? user : null);
// Tuesday, 1 December 2026, 10:00 in Berlin.
const NOW = new Date('2026-12-01T09:00:00Z');
const auth = { authorization: 'Bearer valid' };

const empty: StatisticsSourceData = {
  training: { value: 0, recent: 0 },
  running: { km: 0, runs: 0, recent: 0 },
  todo: { value: 0, recent: 0 },
  habits: { rows: [], completions: [] },
  steps: { total: 0, days: 0, recent: 0 },
  journal: { value: 0, recent: 0 },
  goals: { value: 0, recent: 0, totalSet: 0 },
  planner: { value: 0, recent: 0 },
  notes: { value: 0, recent: 0 },
  leitfragen: { value: 0, recent: 0 },
  activityDates: [],
  firstEntryDate: null,
  points: 0,
  pointsLog: [],
  feed: { saved: 0, rated: 0 },
  feedbackSubmitted: 0,
};

function setup(data: Partial<StatisticsSourceData> = {}, now = NOW) {
  const repository: StatisticsRepository = { load: vi.fn(async () => ({ ...empty, ...data })) };
  return { repository, service: createStatisticsService(repository, () => now) };
}

function tool(result: Awaited<ReturnType<ReturnType<typeof setup>['service']['getOverview']>>, id: string) {
  const found = result.tools.find((entry) => entry.id === id);
  if (!found) throw new Error(`missing tool ${id}`);
  return found;
}

describe('GET /v1/profile/me/statistics', () => {
  it('requires authentication', async () => {
    const app = buildApp({ authTokenVerifier: verify, statisticsService: setup().service });
    const response = await app.inject({ method: 'GET', url: '/v1/profile/me/statistics?timezone=Europe/Berlin&period=day' });
    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it('rejects invalid query parameters', async () => {
    const app = buildApp({ authTokenVerifier: verify, statisticsService: setup().service });
    const urls = [
      '/v1/profile/me/statistics?period=day',
      '/v1/profile/me/statistics?timezone=Not/AZone&period=day',
      '/v1/profile/me/statistics?timezone=Europe/Berlin',
      '/v1/profile/me/statistics?timezone=Europe/Berlin&period=decade',
      '/v1/profile/me/statistics?timezone=Europe/Berlin&period=day&anchor=2026-02-30',
      '/v1/profile/me/statistics?timezone=Europe/Berlin&period=day&anchor=1999-12-31',
      '/v1/profile/me/statistics?timezone=Europe/Berlin&period=day&user_id=someone-else',
    ];
    for (const url of urls) {
      const response = await app.inject({ method: 'GET', url, headers: auth });
      expect(response.statusCode, url).toBe(400);
      expect(response.json().error.code).toBe('VALIDATION_ERROR');
    }
    await app.close();
  });

  it('loads data only for the authenticated user and returns the overview contract', async () => {
    const { repository, service } = setup();
    const app = buildApp({ authTokenVerifier: verify, statisticsService: service });
    const response = await app.inject({
      method: 'GET',
      url: '/v1/profile/me/statistics?timezone=Europe%2FBerlin&period=week',
      headers: auth,
    });
    expect(response.statusCode).toBe(200);
    expect(repository.load).toHaveBeenCalledWith(user.id, 'Europe/Berlin', expect.objectContaining({ startKey: '2026-11-30' }));
    const body = response.json().statistics;
    expect(body.period).toBe('week');
    expect(body.range).toEqual({ start: '2026-11-30', end: '2026-12-06', is_current: true });
    expect(body.first_entry_date).toBeNull();
    expect(body.tools.map((entry: { id: string }) => entry.id)).toEqual([
      'training', 'running', 'todo', 'habits', 'steps', 'journal', 'goals', 'planner', 'notes', 'leitfragen',
    ]);
    expect(body.app).toEqual({
      activity: { current_streak: 0, longest_streak: 0, streak_at_period_end: 0, active_days: 0 },
      points: { balance: 0, earned_in_period: 0, spent_in_period: 0, by_source: [] },
      feed: { saved: 0, rated: 0 },
      feedback: { submitted: 0 },
    });
    await app.close();
  });
});

describe('statistics overview values', () => {
  it('distinguishes "Keine Daten" (null) from 0', async () => {
    const result = await setup({ steps: { total: 0, days: 0, recent: 0 }, notes: null }).service
      .getOverview(user, { timezone: 'Europe/Berlin', period: 'week' });
    expect(tool(result, 'steps')).toMatchObject({ value: null, has_data: false, sample_days: 0 });
    expect(tool(result, 'notes')).toMatchObject({ value: null, has_data: false });
    expect(tool(result, 'todo')).toMatchObject({ value: 0, has_data: false });
    expect(tool(result, 'habits')).toMatchObject({ value: null, total: 0, has_data: false });
  });

  it('averages steps over measured days only and shows the raw value for a single day', async () => {
    const steps = { total: 25_260, days: 3, recent: 10 };
    const week = await setup({ steps }).service.getOverview(user, { timezone: 'Europe/Berlin', period: 'week' });
    expect(tool(week, 'steps')).toMatchObject({ value: 8420, unit: 'steps_per_day', sample_days: 3, has_data: true });

    const day = await setup({ steps: { total: 9120, days: 1, recent: 10 } }).service
      .getOverview(user, { timezone: 'Europe/Berlin', period: 'day' });
    expect(tool(day, 'steps')).toMatchObject({ value: 9120, unit: 'steps', sample_days: 1 });
  });

  it('rounds running distance to one decimal', async () => {
    const result = await setup({ running: { km: 14.249, runs: 3, recent: 3 } }).service
      .getOverview(user, { timezone: 'Europe/Berlin', period: 'week' });
    expect(tool(result, 'running')).toMatchObject({ value: 14.2, unit: 'km', has_data: true });
  });

  it('ranks tools by recent usage with the default order as tie-break', async () => {
    const result = await setup({
      journal: { value: 1, recent: 9 },
      steps: { total: 1000, days: 1, recent: 9 },
      notes: { value: 0, recent: 2 },
    }).service.getOverview(user, { timezone: 'Europe/Berlin', period: 'week' });
    expect(result.tools.slice(0, 4).map((entry) => [entry.id, entry.rank])).toEqual([
      ['steps', 1], ['journal', 2], ['notes', 3], ['training', 4],
    ]);
  });

  it('reports the first entry and starts the "all" range there', async () => {
    const result = await setup({ firstEntryDate: '2026-03-02' }).service
      .getOverview(user, { timezone: 'Europe/Berlin', period: 'all' });
    expect(result.first_entry_date).toBe('2026-03-02');
    expect(result.range).toEqual({ start: '2026-03-02', end: '2026-12-01', is_current: true });
  });

  it('starts "all" today when there is no data yet', async () => {
    const result = await setup().service.getOverview(user, { timezone: 'Europe/Berlin', period: 'all' });
    expect(result.range.start).toBe('2026-12-01');
  });

  it('passes through points and feed values', async () => {
    const result = await setup({ points: 416, feed: { saved: 4, rated: null }, feedbackSubmitted: null }).service
      .getOverview(user, { timezone: 'Europe/Berlin', period: 'month' });
    expect(result.app.points).toEqual({ balance: 416, earned_in_period: 0, spent_in_period: 0, by_source: [] });
    expect(result.app.feed).toEqual({ saved: 4, rated: null });
    expect(result.app.feedback).toEqual({ submitted: null });
  });
});

describe('goals overview', () => {
  it('reports the goals set so far as total next to the goals completed in the period', async () => {
    const result = await setup({ goals: { value: 0, recent: 2, totalSet: 7 } }).service
      .getOverview(user, { timezone: 'Europe/Berlin', period: 'month' });
    expect(tool(result, 'goals')).toMatchObject({ value: 0, total: 7, has_data: true });
    const none = await setup().service.getOverview(user, { timezone: 'Europe/Berlin', period: 'month' });
    expect(tool(none, 'goals')).toMatchObject({ value: 0, total: 0, has_data: false });
  });
});

describe('points overview', () => {
  it('sums earned and spent points per period and groups origins with "other"', async () => {
    const pointsLog = [
      { source: 'video_watch', earned: 90, spent: 0 },
      { source: 'feedback', earned: 30, spent: 0 },
      ...Array.from({ length: 8 }, (_, index) => ({ source: `s${index}`, earned: 1, spent: 0 })),
      { source: 'correction', earned: 0, spent: 5 },
    ];
    const result = await setup({ points: 416, pointsLog }).service
      .getOverview(user, { timezone: 'Europe/Berlin', period: 'week' });
    expect(result.app.points.balance).toBe(416);
    expect(result.app.points.earned_in_period).toBe(128);
    expect(result.app.points.spent_in_period).toBe(5);
    expect(result.app.points.by_source).toHaveLength(9);
    expect(result.app.points.by_source?.slice(0, 2)).toEqual([
      { source: 'video_watch', points: 90 }, { source: 'feedback', points: 30 },
    ]);
    expect(result.app.points.by_source?.[8]).toEqual({ source: 'other', points: 2 });
  });

  it('keeps only the balance when the points log is unavailable', async () => {
    const result = await setup({ points: 12, pointsLog: null }).service
      .getOverview(user, { timezone: 'Europe/Berlin', period: 'day' });
    expect(result.app.points).toEqual({ balance: 12, earned_in_period: null, spent_in_period: null, by_source: null });
  });
});

describe('habit progress', () => {
  const range = (period: 'week' | 'month' | 'all', anchor?: string) => getPeriodRange(NOW, 'Europe/Berlin', period, anchor);
  const habit = (id: string, days: number[], createdAt: string | null = '2026-01-01T08:00:00Z', extra = {}) => ({
    id, days, created_at: createdAt, archived_at: null, is_active: true, disabled: false, ...extra,
  });

  it('counts a Mon/Wed/Fri habit as 3 of 3 in a completed week', () => {
    const result = calculateHabitProgress(
      [habit('h1', [0, 2, 4])],
      [
        { habit_id: 'h1', completed_date: '2026-11-23' },
        { habit_id: 'h1', completed_date: '2026-11-25' },
        { habit_id: 'h1', completed_date: '2026-11-27' },
        // Completion on an unscheduled day does not push the value above 100 %.
        { habit_id: 'h1', completed_date: '2026-11-28' },
      ],
      range('week', '2026-11-25'),
      'Europe/Berlin',
    );
    expect(result).toEqual({ fulfilled: 3, due: 3 });
  });

  it('only counts elapsed days of the current week', () => {
    // Current week: Mon 30 Nov and Tue 1 Dec have elapsed.
    const result = calculateHabitProgress([habit('h1', [0, 1, 2, 3, 4, 5, 6])], [
      { habit_id: 'h1', completed_date: '2026-11-30' },
    ], range('week'), 'Europe/Berlin');
    expect(result).toEqual({ fulfilled: 1, due: 2 });
  });

  it('does not count repetitions before the habit was created', () => {
    // Created on Thursday 26 November (local time) → due Thu–Sun only.
    const result = calculateHabitProgress(
      [habit('h1', [0, 1, 2, 3, 4, 5, 6], '2026-11-25T23:30:00Z')],
      [],
      range('week', '2026-11-25'),
      'Europe/Berlin',
    );
    expect(result).toEqual({ fulfilled: 0, due: 4 });
  });

  it('stops counting after a habit was archived and ignores inactive habits', () => {
    const result = calculateHabitProgress(
      [
        habit('archived', [0, 1, 2, 3, 4, 5, 6], '2026-01-01T08:00:00Z', { archived_at: '2026-11-26T10:00:00Z' }),
        habit('inactive', [0, 1, 2, 3, 4, 5, 6], '2026-01-01T08:00:00Z', { is_active: false }),
      ],
      [],
      range('week', '2026-11-25'),
      'Europe/Berlin',
    );
    // Archived on Thursday → due Mon, Tue, Wed.
    expect(result).toEqual({ fulfilled: 0, due: 3 });
  });

  it('falls back to the first completion when created_at is missing for "all"', () => {
    const result = calculateHabitProgress(
      [habit('h1', [0, 1, 2, 3, 4, 5, 6], null)],
      [{ habit_id: 'h1', completed_date: '2026-11-29' }],
      range('all'),
      'Europe/Berlin',
    );
    expect(result).toEqual({ fulfilled: 1, due: 3 });
  });
});

describe('activity streaks', () => {
  const range = (period: 'week' | 'day', anchor?: string) => getPeriodRange(NOW, 'Europe/Berlin', period, anchor);

  it('keeps the current streak alive until today is over', () => {
    const dates = ['2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30'];
    expect(calculateActivityStreaks(dates, range('day')).current_streak).toBe(4);
    expect(calculateActivityStreaks([...dates, '2026-12-01'], range('day')).current_streak).toBe(5);
    expect(calculateActivityStreaks(['2026-11-28', '2026-11-29'], range('day')).current_streak).toBe(0);
  });

  it('computes the longest streak over all time', () => {
    const dates = ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04', '2026-02-01', '2026-11-30'];
    expect(calculateActivityStreaks(dates, range('day')).longest_streak).toBe(4);
  });

  it('reports the streak at the end of a past week', () => {
    const dates = ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'];
    const past = calculateActivityStreaks(dates, range('week', '2026-11-25'));
    expect(past.streak_at_period_end).toBe(4);
    expect(past.active_days).toBe(4);

    const brokenAtEnd = calculateActivityStreaks(['2026-11-27', '2026-11-28'], range('week', '2026-11-25'));
    expect(brokenAtEnd.streak_at_period_end).toBe(0);
  });
});
