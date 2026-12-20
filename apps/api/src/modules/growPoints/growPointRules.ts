/**
 * Grow Points V2 economy. Change values here only; the database enforces whatever the backend passes.
 *
 * Target: an active user earns roughly 40–80 points per day, so 1 Grow Coin (1,000 points) takes about
 * two to three weeks. Every action has its own daily points limit (Berlin calendar day); there is no
 * overall daily limit by design.
 */
export const POINTS_PER_COIN = 1000;

/** New points stay "pending" this long before they can be converted into coins (window to revoke fraud). */
export const POINTS_HOLD_HOURS = 48;

export type GrowPointAction =
  | 'video_watched'
  | 'feedback_sent'
  | 'training_completed'
  | 'deep_work'
  | 'leitfragen_answer'
  | 'leitfragen_area_completed'
  | 'recommendation_rated'
  | 'challenge_completed';

export type GrowPointRule = {
  action: GrowPointAction;
  /** Points per award (deep work: per full 10 minutes, see DEEP_WORK). */
  points: number;
  /** Maximum points from this action per Berlin day; null = no daily limit (one-time awards). */
  dailyPointsLimit: number | null;
  /** Short German label for the app's point table. */
  label: string;
  /** Short German description of the condition. */
  description: string;
};

export const GROW_POINT_RULES: Record<GrowPointAction, GrowPointRule> = {
  video_watched: {
    action: 'video_watched',
    points: 1,
    dailyPointsLimit: 30,
    label: 'Video angeschaut',
    description: 'Mindestens 80 % eines Videos ohne Vorspulen anschauen. Jedes Video zählt einmal.',
  },
  feedback_sent: {
    action: 'feedback_sent',
    points: 5,
    dailyPointsLimit: 15,
    label: 'Feedback gesendet',
    description: 'Ein ausführliches Feedback zur App senden.',
  },
  training_completed: {
    action: 'training_completed',
    points: 20,
    dailyPointsLimit: 40,
    label: 'Training abgeschlossen',
    description: 'Ein Training vollständig abschließen (mindestens 15 Minuten und 4 Sätze).',
  },
  deep_work: {
    action: 'deep_work',
    points: 1,
    dailyPointsLimit: 24,
    label: 'Deep Work',
    description: '1 Punkt pro 10 Minuten fokussierter Arbeit, ab 15 Minuten.',
  },
  leitfragen_answer: {
    action: 'leitfragen_answer',
    points: 3,
    dailyPointsLimit: 30,
    label: 'Leitfrage beantwortet',
    description: 'Eine Leitfrage ehrlich und ausführlich beantworten. Jede Frage zählt einmal.',
  },
  leitfragen_area_completed: {
    action: 'leitfragen_area_completed',
    points: 15,
    dailyPointsLimit: null,
    label: 'Lebensbereich abgeschlossen',
    description: 'Alle Leitfragen eines Lebensbereichs beantwortet. Einmal pro Bereich.',
  },
  recommendation_rated: {
    action: 'recommendation_rated',
    points: 2,
    dailyPointsLimit: 10,
    label: 'Empfehlung bewertet',
    description: 'Eine Empfehlung zum ersten Mal bewerten.',
  },
  // Community C4: fixed by duration, booked by the challenge tick the day after the end.
  challenge_completed: {
    action: 'challenge_completed',
    points: 7,
    dailyPointsLimit: null,
    label: 'Grow-Challenge geschafft',
    description: '7 Punkte pro Challenge-Tag, wenn du das Ziel einer Grow-Challenge erreichst.',
  },
};

/** C4: Grow Points for a completed Grow challenge (7 per day, so 3 days = 21, 30 days = 210). */
export function challengeRewardPoints(days: number): number {
  return GROW_POINT_RULES.challenge_completed.points * Math.max(0, Math.round(days));
}

export const VIDEO = {
  minWatchRatio: 0.8,
  /** Minimum server-clock gap between two video awards: max(minGapSeconds, minWatchRatio × duration). */
  minGapSeconds: 8,
  maxDurationSeconds: 4 * 60 * 60,
} as const;

export const TRAINING = {
  minActiveSeconds: 15 * 60,
  minSets: 4,
  /** First to last completed set must span at least this long. */
  minSetSpreadSeconds: 5 * 60,
  /** Median gap between consecutive completed sets. */
  minMedianSetGapSeconds: 20,
  /** Sessions that ended longer ago than this earn nothing (no back-dated farming). */
  maxAgeHours: 48,
  /** Tolerance for device clocks running ahead. */
  futureToleranceSeconds: 5 * 60,
} as const;

export const DEEP_WORK = {
  minSeconds: 15 * 60,
  secondsPerPoint: 10 * 60,
  maxPointsPerSession: 12,
  maxAgeHours: 48,
  futureToleranceSeconds: 5 * 60,
} as const;

export const LEITFRAGEN = {
  /** Minimum server-clock gap between two rewarded answers. */
  minAnswerGapSeconds: 20,
} as const;

export const FEEDBACK = {
  /** Feedback must have been sent within this window to be rewarded. */
  maxAgeMinutes: 10,
} as const;
