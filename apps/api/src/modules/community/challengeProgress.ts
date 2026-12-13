import type { ChallengeGoalType } from './challengeRepository.js';

/** Local calendar days are YYYY-MM-DD strings; date math runs in UTC so no zone can shift them. */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export type ProgressInput = {
  goalType: ChallengeGoalType;
  target: number;
  startsOn: string;
  endsOn: string;
  today: string;
  joinedOn: string;
  /** Day → value from the real data (only days with a value). */
  values: Map<string, number>;
};

export type Progress = {
  today: number;
  total: number;
  days_met: number;
  /** Days that count for this person: from the later of start and join day up to the end. */
  required_days: number;
  /** 0..1 */
  percent: number;
  completed: boolean;
  /** Daily goal only: a counted day in the past was missed, so the goal can no longer be reached. */
  missed: boolean;
};

export type HistoryDay = { date: string; value: number; met: boolean };

function firstCountedDay(input: Pick<ProgressInput, 'startsOn' | 'joinedOn'>): string {
  return input.joinedOn > input.startsOn ? input.joinedOn : input.startsOn;
}

export function computeProgress(input: ProgressInput): Progress {
  const from = firstCountedDay(input);
  const requiredDays = Math.max(0, daysBetween(from, input.endsOn) + 1);
  const lastElapsed = input.today < input.endsOn ? input.today : input.endsOn;
  let total = 0;
  let daysMet = 0;
  let missedBefore = false;
  for (let day = from; day <= lastElapsed; day = addDays(day, 1)) {
    const value = input.values.get(day) ?? 0;
    total += value;
    if (value >= input.target) daysMet += 1;
    else if (day < input.today) missedBefore = true;
  }
  const today = input.today >= from && input.today <= input.endsOn ? input.values.get(input.today) ?? 0 : 0;

  if (input.goalType === 'daily') {
    return {
      today,
      total,
      days_met: daysMet,
      required_days: requiredDays,
      percent: requiredDays > 0 ? Math.min(1, daysMet / requiredDays) : 0,
      completed: requiredDays > 0 && daysMet >= requiredDays,
      missed: missedBefore,
    };
  }
  return {
    today,
    total,
    days_met: daysMet,
    required_days: requiredDays,
    percent: Math.min(1, total / input.target),
    completed: total >= input.target,
    missed: false,
  };
}

/** One entry per counted day up to today (or the end), with gaps filled as 0. */
export function buildHistory(input: ProgressInput): HistoryDay[] {
  const from = firstCountedDay(input);
  const last = input.today < input.endsOn ? input.today : input.endsOn;
  const days: HistoryDay[] = [];
  for (let day = from; day <= last; day = addDays(day, 1)) {
    const value = input.values.get(day) ?? 0;
    days.push({ date: day, value, met: input.goalType === 'daily' ? value >= input.target : false });
  }
  return days;
}

export type RankedEntry<T> = T & { rank: number | null };

/** Daily goals rank by days met, then total; total goals by total. Ties share a place. */
export function rankEntries<T extends { progress: Progress; username: string }>(
  entries: T[],
  goalType: ChallengeGoalType,
  rankingEnabled: boolean,
): Array<RankedEntry<T>> {
  const score = (entry: T) => (goalType === 'daily' ? [entry.progress.days_met, entry.progress.total] : [entry.progress.total, 0]);
  if (!rankingEnabled) {
    return [...entries]
      .sort((a, b) => Number(b.progress.completed) - Number(a.progress.completed) || a.username.localeCompare(b.username))
      .map((entry) => ({ ...entry, rank: null }));
  }
  const sorted = [...entries].sort((a, b) => {
    const [a1, a2] = score(a);
    const [b1, b2] = score(b);
    return b1 - a1 || b2 - a2 || a.username.localeCompare(b.username);
  });
  let rank = 0;
  let previous: number[] | null = null;
  return sorted.map((entry, index) => {
    const current = score(entry);
    if (!previous || current[0] !== previous[0] || current[1] !== previous[1]) rank = index + 1;
    previous = current;
    return { ...entry, rank };
  });
}
