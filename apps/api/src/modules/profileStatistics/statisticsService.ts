import type { AuthUser } from '../../auth/types.js';
import { normalizedDays } from '../profileStats/profileStatsService.js';
import { addLocalDays, dateKey, localDayOfWeek, localParts, type LocalDate } from '../profileStats/timezone.js';
import {
  compareLocalDates,
  eachLocalDay,
  getPeriodRange,
  parseDateKey,
  type PeriodRange,
} from './periodRange.js';
import { summarizePoints } from './tools/pointsStatistics.js';
import {
  createStatisticsRepository,
  type StatisticsHabitCompletionRow,
  type StatisticsHabitRow,
  type StatisticsRepository,
  type StatisticsSourceData,
} from './statisticsRepository.js';
import {
  STATISTICS_TOOL_IDS,
  statisticsQuerySchema,
  statisticsResponseSchema,
  type StatisticsResponse,
  type StatisticsToolId,
  type StatisticsToolSummary,
} from './statisticsSchemas.js';

/** Tie-break order for tools with the same recent usage. */
const DEFAULT_TOOL_ORDER: readonly StatisticsToolId[] = STATISTICS_TOOL_IDS;

function toLocalDate(timestamp: string | null, timeZone: string): LocalDate | null {
  if (!timestamp) return null;
  const instant = new Date(timestamp);
  if (Number.isNaN(instant.getTime())) return null;
  const parts = localParts(instant, timeZone);
  return { year: parts.year, month: parts.month, day: parts.day };
}

function maxDate(a: LocalDate, b: LocalDate): LocalDate {
  return compareLocalDates(a, b) >= 0 ? a : b;
}

function minDate(a: LocalDate, b: LocalDate): LocalDate {
  return compareLocalDates(a, b) <= 0 ? a : b;
}

/**
 * Fulfilled vs. due habit repetitions in the elapsed part of the period.
 *
 * A repetition is due on every scheduled weekday from the day the habit was created until today (or the day before
 * it was archived). Only completions on due days count, so "X von Y" can never exceed 100 %. Habits have no
 * schedule history, so past weeks use the current schedule.
 */
export function calculateHabitProgress(
  habits: StatisticsHabitRow[],
  completions: StatisticsHabitCompletionRow[],
  range: PeriodRange,
  timeZone: string,
): { fulfilled: number; due: number } {
  const done = new Set(completions.map((completion) => `${completion.habit_id}|${completion.completed_date}`));
  const firstCompletion = new Map<string, LocalDate>();
  for (const completion of completions) {
    const date = parseDateKey(completion.completed_date);
    const known = firstCompletion.get(completion.habit_id);
    if (!known || compareLocalDates(date, known) < 0) firstCompletion.set(completion.habit_id, date);
  }

  let due = 0;
  let fulfilled = 0;
  for (const habit of habits) {
    if (!habit.id || habit.is_active === false || habit.disabled === true) continue;
    const days = normalizedDays(habit.days);
    if (days.length === 0) continue;

    const created = toLocalDate(habit.created_at, timeZone)
      ?? firstCompletion.get(habit.id)
      ?? (range.period === 'all' ? range.today : range.start);
    const archived = toLocalDate(habit.archived_at, timeZone);
    const from = maxDate(range.start, created);
    const to = archived ? minDate(range.lastElapsed, addLocalDays(archived, -1)) : range.lastElapsed;

    for (const day of eachLocalDay(from, to)) {
      if (!days.includes(localDayOfWeek(day))) continue;
      due += 1;
      if (done.has(`${habit.id}|${dateKey(day)}`)) fulfilled += 1;
    }
  }
  return { fulfilled, due };
}

function streakEndingAt(active: Set<string>, end: LocalDate): number {
  let streak = 0;
  let day = end;
  while (active.has(dateKey(day))) {
    streak += 1;
    day = addLocalDays(day, -1);
  }
  return streak;
}

/**
 * GROW activity streak: a day counts once at least one conscious activity was saved, several activities on one
 * day still count as one day. Today does not break the current streak until it is over.
 */
export function calculateActivityStreaks(activityDates: string[], range: PeriodRange) {
  const active = new Set(activityDates);
  const yesterday = addLocalDays(range.today, -1);
  const current = active.has(range.todayKey) ? streakEndingAt(active, range.today) : streakEndingAt(active, yesterday);

  let longest = 0;
  let run = 0;
  let previous: LocalDate | null = null;
  for (const key of [...active].sort()) {
    const date = parseDateKey(key);
    run = previous && dateKey(addLocalDays(previous, 1)) === key ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = date;
  }

  const atPeriodEnd = range.isCurrent ? current : streakEndingAt(active, range.lastElapsed);
  const activeDays = activityDates.filter((key) => key >= range.startKey && key <= range.lastElapsedKey).length;

  return { current_streak: current, longest_streak: longest, streak_at_period_end: atPeriodEnd, active_days: activeDays };
}

type ToolDraft = Omit<StatisticsToolSummary, 'rank'> & { recent: number };

function countTool(id: StatisticsToolId, unit: StatisticsToolSummary['unit'], source: { value: number; recent: number } | null): ToolDraft {
  return {
    id,
    value: source ? source.value : null,
    total: null,
    unit,
    sample_days: null,
    has_data: (source?.value ?? 0) > 0,
    recent: source?.recent ?? 0,
  };
}

function buildTools(source: StatisticsSourceData, range: PeriodRange, timeZone: string): StatisticsToolSummary[] {
  const habitProgress = source.habits
    ? calculateHabitProgress(source.habits.rows, source.habits.completions, range, timeZone)
    : null;
  const habitRecent = source.habits
    ? source.habits.completions.filter((row) => row.completed_date >= range.recentStartKey && row.completed_date <= range.todayKey).length
    : 0;

  const stepsAverage = source.steps && source.steps.days > 0 ? Math.round(source.steps.total / source.steps.days) : null;

  const drafts: ToolDraft[] = [
    countTool('training', 'sessions', source.training),
    {
      id: 'running',
      value: source.running ? Math.round(source.running.km * 10) / 10 : null,
      total: null,
      unit: 'km',
      sample_days: null,
      has_data: (source.running?.runs ?? 0) > 0,
      recent: source.running?.recent ?? 0,
    },
    countTool('todo', 'completed', source.todo),
    {
      id: 'habits',
      value: habitProgress && habitProgress.due > 0 ? habitProgress.fulfilled : null,
      total: habitProgress ? habitProgress.due : null,
      unit: 'fulfilled',
      sample_days: null,
      has_data: (habitProgress?.due ?? 0) > 0,
      recent: habitRecent,
    },
    {
      id: 'steps',
      // A single day shows that day's steps, longer periods the average over measured days only.
      value: range.period === 'day' ? (source.steps && source.steps.days > 0 ? source.steps.total : null) : stepsAverage,
      total: null,
      unit: range.period === 'day' ? 'steps' : 'steps_per_day',
      sample_days: source.steps ? source.steps.days : null,
      has_data: (source.steps?.days ?? 0) > 0,
      recent: source.steps?.recent ?? 0,
    },
    countTool('journal', 'days', source.journal),
    {
      // `value` = goals completed in the period (kept for older app builds), `total` = goals set so far.
      ...countTool('goals', 'completed', source.goals),
      total: source.goals ? source.goals.totalSet : null,
      has_data: (source.goals?.totalSet ?? 0) > 0 || (source.goals?.value ?? 0) > 0,
    },
    countTool('planner', 'days', source.planner),
    countTool('notes', 'notes', source.notes),
    countTool('leitfragen', 'answered', source.leitfragen),
  ];

  return drafts
    .map((draft) => ({ draft, order: DEFAULT_TOOL_ORDER.indexOf(draft.id) }))
    .sort((a, b) => b.draft.recent - a.draft.recent || a.order - b.order)
    .map(({ draft: { recent: _recent, ...tool } }, index) => ({ ...tool, rank: index + 1 }));
}

function pointsOverview(source: StatisticsSourceData) {
  if (!source.pointsLog) return { balance: source.points, earned_in_period: null, spent_in_period: null, by_source: null };
  const summary = summarizePoints(source.pointsLog);
  return { balance: source.points, earned_in_period: summary.earned, spent_in_period: summary.spent, by_source: summary.by_source };
}

export type StatisticsService = ReturnType<typeof createStatisticsService>;

export function createStatisticsService(
  repository: StatisticsRepository = createStatisticsRepository(),
  now: () => Date = () => new Date(),
) {
  return {
    async getOverview(user: AuthUser, query: unknown): Promise<StatisticsResponse> {
      const { timezone, period, anchor } = statisticsQuerySchema.parse(query);
      const range = getPeriodRange(now(), timezone, period, anchor);
      const source = await repository.load(user.id, timezone, range);

      const firstEntry = source.firstEntryDate && source.firstEntryDate <= range.todayKey ? source.firstEntryDate : null;
      const start = period === 'all' ? (firstEntry ?? range.todayKey) : range.startKey;

      return statisticsResponseSchema.parse({
        period,
        range: { start, end: range.endKey, is_current: range.isCurrent },
        first_entry_date: firstEntry,
        tools: buildTools(source, range, timezone),
        app: {
          activity: calculateActivityStreaks(source.activityDates, range),
          points: pointsOverview(source),
          feed: source.feed ?? { saved: 0, rated: null },
          feedback: { submitted: source.feedbackSubmitted },
        },
      });
    },
  };
}
