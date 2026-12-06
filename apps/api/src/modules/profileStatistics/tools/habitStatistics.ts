import { z } from 'zod';
import { normalizedDays } from '../../profileStats/profileStatsService.js';
import { addLocalDays, dateKey, localDayOfWeek, localParts, type LocalDate } from '../../profileStats/timezone.js';
import { compareLocalDates, eachLocalDay, parseDateKey, type PeriodRange } from '../periodRange.js';
import type { StatisticsHabitCompletionRow, StatisticsHabitRow } from '../statisticsRepository.js';
import { calculateHabitProgress } from '../statisticsService.js';
import { addDaily, type ToolHandler } from './toolTypes.js';

export const HABIT_DAY_STATUSES = ['done', 'missed', 'open', 'not_due', 'future', 'before_start'] as const;
type HabitDayStatus = (typeof HABIT_DAY_STATUSES)[number];

export type HabitDetailRow = StatisticsHabitRow & { name: string | null };

export const habitsDataSchema = z.object({
  fulfilled: z.number().int().nonnegative(),
  due: z.number().int().nonnegative(),
  /** Fulfilled ÷ due in percent, null without due repetitions. */
  rate: z.number().int().min(0).max(100).nullable(),
  habits: z.array(z.object({
    id: z.string(),
    name: z.string(),
    days: z.array(z.number().int().min(0).max(6)),
    fulfilled: z.number().int().nonnegative(),
    due: z.number().int().nonnegative(),
    current_streak: z.number().int().nonnegative(),
    longest_streak: z.number().int().nonnegative(),
    /** Only for week and month. `open` = due today and not done yet. */
    calendar: z.array(z.object({ date: z.string(), status: z.enum(HABIT_DAY_STATUSES) })).nullable(),
  })),
});

export type HabitsData = z.infer<typeof habitsDataSchema>;

function toLocalDate(timestamp: string | null, timeZone: string): LocalDate | null {
  if (!timestamp) return null;
  const instant = new Date(timestamp);
  if (Number.isNaN(instant.getTime())) return null;
  const parts = localParts(instant, timeZone);
  return { year: parts.year, month: parts.month, day: parts.day };
}

type HabitWindow = { days: number[]; start: LocalDate; lastActive: LocalDate | null };

function habitWindow(habit: HabitDetailRow, firstCompletion: LocalDate | undefined, range: PeriodRange, timeZone: string): HabitWindow {
  // Same fallback as calculateHabitProgress so that totals and per-habit values agree.
  const start = toLocalDate(habit.created_at, timeZone)
    ?? firstCompletion
    ?? (range.period === 'all' ? range.today : range.start);
  const archived = toLocalDate(habit.archived_at, timeZone);
  return { days: normalizedDays(habit.days), start, lastActive: archived ? addLocalDays(archived, -1) : null };
}

function isDue(window: HabitWindow, day: LocalDate): boolean {
  if (compareLocalDates(day, window.start) < 0) return false;
  if (window.lastActive && compareLocalDates(day, window.lastActive) > 0) return false;
  return window.days.includes(localDayOfWeek(day));
}

/**
 * Streaks count consecutive due days that were fulfilled; days that are not due are skipped.
 * A due day today that is still open does not break the current streak.
 */
export function habitStreaks(window: HabitWindow, done: Set<string>, today: LocalDate) {
  const last = window.lastActive && compareLocalDates(window.lastActive, today) < 0 ? window.lastActive : today;
  let longest = 0;
  let run = 0;
  for (const day of eachLocalDay(window.start, last)) {
    if (!isDue(window, day)) continue;
    if (done.has(dateKey(day))) {
      run += 1;
      longest = Math.max(longest, run);
    } else if (compareLocalDates(day, today) !== 0) {
      run = 0;
    }
  }

  let current = 0;
  for (let day = last; compareLocalDates(day, window.start) >= 0; day = addLocalDays(day, -1)) {
    if (!isDue(window, day)) continue;
    if (done.has(dateKey(day))) current += 1;
    else if (compareLocalDates(day, today) === 0) continue;
    else break;
  }
  return { current, longest };
}

function calendarStatus(window: HabitWindow, done: Set<string>, day: LocalDate, today: LocalDate): HabitDayStatus {
  if (compareLocalDates(day, today) > 0) return 'future';
  if (compareLocalDates(day, window.start) < 0 || (window.lastActive && compareLocalDates(day, window.lastActive) > 0)) {
    return 'before_start';
  }
  if (!window.days.includes(localDayOfWeek(day))) return done.has(dateKey(day)) ? 'done' : 'not_due';
  if (done.has(dateKey(day))) return 'done';
  return compareLocalDates(day, today) === 0 ? 'open' : 'missed';
}

export function calculateHabits(
  habits: HabitDetailRow[],
  completions: StatisticsHabitCompletionRow[],
  range: PeriodRange,
  timeZone: string,
): { data: HabitsData; daily: Map<string, number> } {
  const active = habits.filter((habit) => habit.id && habit.is_active !== false && habit.disabled !== true);
  const doneByHabit = new Map<string, Set<string>>();
  const firstCompletion = new Map<string, LocalDate>();
  for (const completion of completions) {
    const set = doneByHabit.get(completion.habit_id) ?? new Set<string>();
    set.add(completion.completed_date);
    doneByHabit.set(completion.habit_id, set);
    const date = parseDateKey(completion.completed_date);
    const known = firstCompletion.get(completion.habit_id);
    if (!known || compareLocalDates(date, known) < 0) firstCompletion.set(completion.habit_id, date);
  }

  const withCalendar = range.period === 'week' || range.period === 'month';
  const daily = new Map<string, number>();
  const perHabit = active.map((habit) => {
    const done = doneByHabit.get(habit.id) ?? new Set<string>();
    const window = habitWindow(habit, firstCompletion.get(habit.id), range, timeZone);
    const habitCompletions = completions.filter((row) => row.habit_id === habit.id);
    const progress = calculateHabitProgress([habit], habitCompletions, range, timeZone);
    for (const day of eachLocalDay(range.start, range.lastElapsed)) {
      if (isDue(window, day) && done.has(dateKey(day))) addDaily(daily, dateKey(day), 1);
    }
    const streaks = habitStreaks(window, done, range.today);
    return {
      id: habit.id,
      name: (habit.name ?? '').trim() || 'Gewohnheit',
      days: window.days,
      fulfilled: progress.fulfilled,
      due: progress.due,
      current_streak: streaks.current,
      longest_streak: streaks.longest,
      calendar: withCalendar
        ? [...eachLocalDay(range.start, range.end)].map((day) => ({
          date: dateKey(day),
          status: calendarStatus(window, done, day, range.today),
        }))
        : null,
    };
  });

  const total = calculateHabitProgress(active, completions, range, timeZone);
  return {
    data: {
      fulfilled: total.fulfilled,
      due: total.due,
      rate: total.due > 0 ? Math.round((total.fulfilled / total.due) * 100) : null,
      // Habits without due repetitions in the period stay listed (e.g. for the calendar), most due first.
      habits: perHabit.sort((a, b) => b.due - a.due || a.name.localeCompare(b.name, 'de')),
    },
    daily,
  };
}

export const habitsHandler: ToolHandler<typeof habitsDataSchema> = {
  schema: habitsDataSchema,
  async load({ optional, userId, timeZone, range }) {
    const [habits, completions] = await Promise.all([
      optional<HabitDetailRow, HabitDetailRow[]>(
        'habits',
        `select id::text as id, name, days,
           to_jsonb(habits)->>'created_at' as created_at,
           to_jsonb(habits)->>'archived_at' as archived_at,
           (to_jsonb(habits)->>'is_active')::boolean as is_active,
           (to_jsonb(habits)->>'disabled')::boolean as disabled
         from public.habits where user_id = $1`,
        [userId],
        (rows) => rows,
      ),
      // All-time completions are needed for the longest streak.
      optional<StatisticsHabitCompletionRow, StatisticsHabitCompletionRow[]>(
        'habit_completions',
        `select habit_id::text as habit_id, completed_date::text as completed_date
         from public.habit_completions where user_id = $1 and completed_date <= $2::date`,
        [userId, range.todayKey],
        (rows) => rows,
      ),
    ]);

    const { data, daily } = calculateHabits(habits ?? [], completions ?? [], range, timeZone);
    return { data, daily, aggregate: 'sum', available: habits !== null && completions !== null };
  },
};
