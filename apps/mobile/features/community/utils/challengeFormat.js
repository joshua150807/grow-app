// C2: labels and limits for challenges. Ranges mirror TARGET_RANGES in the API
// (apps/api/src/modules/community/challengeService.ts); the server checks them again.

export const CHALLENGE_METRICS = [
  { key: 'steps', label: 'Schritte', icon: 'footsteps-outline', hint: 'Schritte aus Grow, höchstens 50.000 pro Tag' },
  { key: 'deep_work_minutes', label: 'Deep Work', icon: 'hourglass-outline', hint: 'Abgeschlossene Deep-Work-Sitzungen in Minuten' },
  { key: 'training_sessions', label: 'Training', icon: 'barbell-outline', hint: 'Abgeschlossene Trainings, Ruhetage zählen nicht' },
];

export const TARGET_RANGES = {
  steps: { daily: [1000, 50000], total: [5000, 1500000] },
  deep_work_minutes: { daily: [5, 600], total: [30, 18000] },
  training_sessions: { daily: [1, 3], total: [1, 60] },
};

export const TARGET_PRESETS = {
  steps: { daily: [6000, 8000, 10000, 12000, 15000], total: [50000, 100000, 200000, 300000] },
  deep_work_minutes: { daily: [30, 60, 90, 120, 180], total: [300, 600, 900, 1200] },
  training_sessions: { daily: [1, 2], total: [3, 5, 10, 20] },
};

const TARGET_STEPS = {
  steps: { daily: 1000, total: 10000 },
  deep_work_minutes: { daily: 15, total: 60 },
  training_sessions: { daily: 1, total: 1 },
};

export const DURATION_OPTIONS = [3, 7, 14, 21, 30];
export const MIN_DAYS = 3;
export const MAX_DAYS = 30;
export const MAX_START_DELAY_DAYS = 14;
export const MAX_CHALLENGE_PEOPLE = 20;

export function getMetric(metric) {
  return CHALLENGE_METRICS.find((item) => item.key === metric) ?? CHALLENGE_METRICS[0];
}

export function defaultTarget(metric, goalType) {
  const presets = TARGET_PRESETS[metric]?.[goalType] ?? [];
  return presets[Math.min(2, presets.length - 1)] ?? presets[0] ?? 1;
}

export function clampTarget(metric, goalType, value) {
  const [min, max] = TARGET_RANGES[metric]?.[goalType] ?? [1, 1];
  const number = Math.round(Number(value));
  if (!Number.isFinite(number)) return min;
  return Math.min(max, Math.max(min, number));
}

/** One step up or down; jumps to the next multiple of the step size so values stay round. */
export function stepTarget(metric, goalType, value, direction) {
  const size = TARGET_STEPS[metric]?.[goalType] ?? 1;
  const base = Math.round(Number(value) || 0);
  const next = direction > 0 ? Math.floor(base / size) * size + size : Math.ceil(base / size) * size - size;
  return clampTarget(metric, goalType, next);
}

/** Thousands with a dot, as in German ("10.000"). Hermes has no reliable Intl in every build. */
export function formatNumber(value) {
  const number = Math.max(0, Math.round(Number(value) || 0));
  return String(number).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function formatMinutes(value) {
  const minutes = Math.max(0, Math.round(Number(value) || 0));
  if (minutes < 60) return `${minutes} Min.`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} Std. ${rest} Min.` : `${formatNumber(hours)} Std.`;
}

/** "8.432 Schritte", "1 Std. 30 Min.", "2 Trainings". `short` drops the unit for steps. */
export function formatMetricValue(metric, value, { short = false } = {}) {
  if (metric === 'deep_work_minutes') return formatMinutes(value);
  if (metric === 'training_sessions') {
    const number = Math.max(0, Math.round(Number(value) || 0));
    return number === 1 ? '1 Training' : `${number} Trainings`;
  }
  return short ? formatNumber(value) : `${formatNumber(value)} Schritte`;
}

export function formatGoal({ metric, goalType, target }) {
  const value = formatMetricValue(metric, target);
  return goalType === 'daily' ? `${value} pro Tag` : `${value} insgesamt`;
}

/** Suggested name when the creator leaves the title empty. */
export function suggestTitle({ metric, goalType, target, days }) {
  const value = formatMetricValue(metric, target);
  const span = days ? `${days} Tage` : '';
  if (goalType === 'daily') return span ? `${span} · ${value} am Tag` : `${value} am Tag`;
  return span ? `${value} in ${span}n` : value;
}

function parseDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  return match ? { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) } : null;
}

export function formatShortDate(value) {
  const date = parseDate(value);
  return date ? `${String(date.day).padStart(2, '0')}.${String(date.month).padStart(2, '0')}.` : '';
}

export function formatPeriod({ startsOn, endsOn }) {
  return `${formatShortDate(startsOn)} – ${formatShortDate(endsOn)}`;
}

/** Local calendar date as YYYY-MM-DD, `offset` days from today. */
export function localDate(offset = 0, now = new Date()) {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function daysUntil(value, now = new Date()) {
  const date = parseDate(value);
  if (!date) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((new Date(date.year, date.month - 1, date.day) - today) / 86400000);
}

/** "Noch 5 Tage", "Letzter Tag", "Startet morgen", "Beendet". */
export function formatTimeLeft(challenge, now = new Date()) {
  if (challenge.status === 'cancelled') return 'Abgesagt';
  if (challenge.status === 'ended') return 'Beendet';
  if (challenge.status === 'upcoming') {
    const days = daysUntil(challenge.startsOn, now);
    if (days === 1) return 'Startet morgen';
    if (days !== null && days > 1) return `Startet in ${days} Tagen`;
    return `Startet am ${formatShortDate(challenge.startsOn)}`;
  }
  if (challenge.daysLeft <= 1) return 'Letzter Tag';
  return `Noch ${challenge.daysLeft} Tage`;
}

/** Second line of a progress card: what counts for the goal right now. */
export function formatProgressLine(challenge) {
  const progress = challenge.myProgress;
  if (!progress) return formatGoal(challenge);
  if (challenge.status === 'upcoming') return formatGoal(challenge);
  if (challenge.goalType === 'daily') {
    return `Heute ${formatMetricValue(challenge.metric, progress.today, { short: true })} / ${formatMetricValue(challenge.metric, challenge.target)}`;
  }
  return `${formatMetricValue(challenge.metric, progress.total, { short: true })} / ${formatMetricValue(challenge.metric, challenge.target)}`;
}

/** Short status for the own progress: done, missed or still open. */
export function getProgressState(challenge) {
  const progress = challenge.myProgress;
  if (!progress) return null;
  if (progress.completed) return { tone: 'done', label: 'Ziel erreicht' };
  if (progress.missed) return { tone: 'missed', label: 'Einen Tag verpasst' };
  if (challenge.status === 'ended') return { tone: 'missed', label: 'Nicht geschafft' };
  if (challenge.goalType === 'daily' && challenge.status === 'running' && progress.today >= challenge.target) {
    return { tone: 'today', label: 'Heute geschafft' };
  }
  return null;
}

/** Ranking/participant line: "5 von 7 Tagen" or "62.000 Schritte". */
export function formatParticipantProgress(challenge, progress) {
  if (challenge.goalType === 'daily') return `${progress.daysMet} von ${progress.requiredDays} Tagen`;
  return formatMetricValue(challenge.metric, progress.total);
}

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

export function weekdayLabel(value) {
  const date = parseDate(value);
  if (!date) return '';
  return WEEKDAYS[new Date(date.year, date.month - 1, date.day).getDay()];
}

/** Bars for the history chart: share of the highest value (or the daily target), at least a sliver. */
export function buildHistoryBars(history, { target, goalType } = {}) {
  const days = Array.isArray(history) ? history : [];
  const reference = Math.max(1, goalType === 'daily' ? target ?? 0 : 0, ...days.map((day) => day.value));
  return days.map((day) => ({ ...day, height: day.value > 0 ? Math.max(0.04, day.value / reference) : 0 }));
}

/** Where the dashed target line sits in the chart (daily goals only). */
export function historyTargetLine(history, { target, goalType } = {}) {
  if (goalType !== 'daily' || !target) return null;
  const values = (Array.isArray(history) ? history : []).map((day) => day.value);
  return target / Math.max(target, ...values);
}

export function challengeListsEmpty({ invites, active, discover }) {
  return (invites?.length ?? 0) + (active?.length ?? 0) + (discover?.length ?? 0) === 0;
}

/** Start choices for the create form: today, tomorrow and next Monday (if different). */
export function startOptions(now = new Date()) {
  const options = [
    { key: 'today', label: 'Heute', offset: 0 },
    { key: 'tomorrow', label: 'Morgen', offset: 1 },
  ];
  const toMonday = ((8 - now.getDay()) % 7) || 7;
  if (toMonday > 1) options.push({ key: 'monday', label: `Montag, ${formatShortDate(localDate(toMonday, now))}`, offset: toMonday });
  return options.map((option) => ({ ...option, date: option.offset === 0 ? null : localDate(option.offset, now) }));
}

/** C4: Grow challenges give a fixed 7 Grow Points per day (same rule as the backend). */
export const GROW_POINTS_PER_DAY = 7;
export const MAX_OFFICIAL_START_DELAY_DAYS = 60;

export function challengeRewardPoints(days) {
  const count = Math.round(Number(days));
  return Number.isFinite(count) && count > 0 ? count * GROW_POINTS_PER_DAY : 0;
}

export const MEDALS = { 1: '🥇', 2: '🥈', 3: '🥉' };

/** C4: "Platz 2" with a medal for 1–3, or null without ranking/result. */
export function formatPlace(rank) {
  const place = Number(rank);
  if (!Number.isInteger(place) || place < 1) return null;
  return MEDALS[place] ? `${MEDALS[place]} Platz ${place}` : `Platz ${place}`;
}

/** C4: status line of a done card: "Geschafft · 🥈 Platz 2 · +49 Punkte" (short, fits one line). */
export function formatDoneLine(challenge) {
  if (challenge.status === 'cancelled') return 'Abgesagt';
  if (challenge.myStatus === 'left') return 'Verlassen';
  const parts = [challenge.myProgress?.completed ? 'Geschafft' : 'Nicht geschafft'];
  const place = challenge.rankingEnabled && challenge.participantCount > 1 ? formatPlace(challenge.myRank) : null;
  if (place) parts.push(place);
  if (challenge.myRewardPoints > 0) parts.push(`+${formatNumber(challenge.myRewardPoints)} Punkte`);
  return parts.join(' · ');
}

/**
 * C4: result card on an ended challenge. Before the results are booked (the morning after),
 * place and points come from the live ranking and "pending" is true.
 */
export function getChallengeResult(challenge) {
  if (challenge.status !== 'ended' || challenge.myStatus !== 'joined' || !challenge.myProgress) return null;
  const completed = challenge.myProgress.completed;
  const booked = challenge.myRewardPoints !== null && challenge.myRewardPoints !== undefined;
  const liveRank = challenge.participants?.find((entry) => entry.isMe)?.rank ?? null;
  const rank = challenge.rankingEnabled ? challenge.myRank ?? liveRank : null;
  const people = challenge.participants?.length || challenge.participantCount;
  let points = 0;
  if (booked) points = challenge.myRewardPoints;
  else if (completed && challenge.kind === 'official') points = challenge.rewardPoints;
  return {
    completed,
    title: completed ? 'Geschafft 🏆' : 'Diesmal nicht',
    place: rank && people > 1 ? `${formatPlace(rank)} von ${formatNumber(people)}` : null,
    points,
    pending: !booked && points > 0,
  };
}
