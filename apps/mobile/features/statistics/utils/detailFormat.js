import { MONTH_NAMES, parseDateKey } from './periodUtils';
import { formatDecimal, formatInteger } from './statisticsFormat';

const MONTH_SHORT = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'];
const MONTH_INITIALS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const WEEKDAY_SHORT_MONDAY_FIRST = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

/** "4 h 05 min", "35 min", "0 min". */
export function formatDurationMinutes(minutes) {
  const total = Math.max(0, Math.round(Number(minutes) || 0));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${rest} min`;
  return `${hours} h ${String(rest).padStart(2, '0')} min`;
}

/** "5:20 /km" from seconds per kilometre. */
export function formatPace(secondsPerKm) {
  const total = Math.round(Number(secondsPerKm) || 0);
  if (total <= 0) return null;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')} /km`;
}

/** "4.560 kg", or tonnes from 10 t on ("12,4 t"). */
export function formatVolume(kilograms) {
  const value = Math.max(0, Number(kilograms) || 0);
  return value >= 10000 ? `${formatDecimal(value / 1000)} t` : `${formatInteger(value)} kg`;
}

export function formatPercent(value) {
  return value === null || value === undefined ? null : `${formatInteger(value)} %`;
}

export function formatKm(value) {
  return `${formatDecimal(value)} km`;
}

/** "25. Nov." from a date key or an ISO timestamp (the local day of the device). */
export function formatDayShort(value) {
  if (typeof value !== 'string') return '';
  const key = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : localKeyOfTimestamp(value);
  const date = parseDateKey(key);
  return date ? `${date.day}. ${MONTH_SHORT[date.month - 1]}` : '';
}

/** "25. November 2026". */
export function formatDayLong(key) {
  const date = parseDateKey(key);
  return date ? `${date.day}. ${MONTH_NAMES[date.month - 1]} ${date.year}` : '';
}

function localKeyOfTimestamp(value) {
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) return null;
  return `${instant.getFullYear()}-${String(instant.getMonth() + 1).padStart(2, '0')}-${String(instant.getDate()).padStart(2, '0')}`;
}

function weekdayIndex(key) {
  const date = parseDateKey(key);
  if (!date) return 0;
  const sundayFirst = new Date(Date.UTC(date.year, date.month - 1, date.day, 12)).getUTCDay();
  return sundayFirst === 0 ? 6 : sundayFirst - 1;
}

/** Axis label of a series point for the given bucket kind and period. */
export function formatBucketLabel(point, bucket, period) {
  if (!point) return '';
  if (bucket === 'day') {
    return period === 'week' ? WEEKDAY_SHORT_MONDAY_FIRST[weekdayIndex(point.start)] : String(parseDateKey(point.start)?.day ?? '');
  }
  if (bucket === 'month') {
    const date = parseDateKey(point.start);
    return date ? MONTH_INITIALS[date.month - 1] : '';
  }
  if (bucket === 'year') return String(parseDateKey(point.start)?.year ?? '');
  return '';
}

/** Accessible name of a series point ("25. Nov.", "November 2026", "2026"). */
export function formatBucketName(point, bucket) {
  const date = parseDateKey(point?.start);
  if (!date) return '';
  if (bucket === 'month') return `${MONTH_NAMES[date.month - 1]} ${date.year}`;
  if (bucket === 'year') return String(date.year);
  return formatDayShort(point.start);
}

// Same wording as the backend point table (growPointRules.ts), so every row reads in German.
const POINT_SOURCE_LABELS = {
  video_watched: 'Videos angesehen',
  feedback_sent: 'Feedback gesendet',
  challenge_completed: 'Grow-Challenges',
  training_completed: 'Training abgeschlossen',
  training_session: 'Training abgeschlossen',
  deep_work: 'Deep Work',
  deep_work_session: 'Deep Work',
  leitfragen_answer: 'Leitfrage beantwortet',
  leitfragen_question: 'Leitfrage beantwortet',
  leitfragen_area_completed: 'Lebensbereich abgeschlossen',
  leitfragen_area: 'Lebensbereich abgeschlossen',
  recommendation_rated: 'Empfehlung bewertet',
  coin_conversion: 'In Coins umgetauscht',
  other: 'Sonstiges',
  unknown: 'Sonstiges',
};

/** Human label for a points origin key; unknown keys fall back to "Sonstiges" instead of an English key. */
export function formatPointSource(key) {
  if (typeof key !== 'string' || !key) return 'Sonstiges';
  return POINT_SOURCE_LABELS[key] ?? 'Sonstiges';
}

export const ACTIVITY_SOURCE_LABELS = {
  training: 'Training',
  todo: 'To-dos',
  habits: 'Gewohnheiten',
  journal: 'Journal',
  notes: 'Notizen',
  goals: 'Ziele',
};
