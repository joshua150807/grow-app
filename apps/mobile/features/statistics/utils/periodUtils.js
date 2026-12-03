// Period helpers for the personal statistics. Works on local date keys (YYYY-MM-DD) only; the backend
// computes the exact period boundaries in the user's timezone, the app only moves the anchor and builds labels.

export const MONTH_NAMES = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];
const MONTH_SHORT = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'];
const WEEKDAY_SHORT = ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'];

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseDateKey(key) {
  const match = DATE_KEY.exec(typeof key === 'string' ? key : '');
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

export function toDateKey({ year, month, day }) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Today's local date key on this device (never via toISOString, which would give the UTC day). */
export function localTodayKey(now = new Date()) {
  return toDateKey({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() });
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function addDays(date, days) {
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day + days, 12));
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() };
}

function addMonths(date, months) {
  const total = date.year * 12 + (date.month - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return { year, month, day: Math.min(date.day, daysInMonth(year, month)) };
}

/** Moves the anchor one period back (-1) or forward (+1). Month and year steps clamp to the month end. */
export function shiftAnchor(period, anchorKey, direction) {
  const date = parseDateKey(anchorKey);
  if (!date || period === 'all') return anchorKey;
  switch (period) {
    case 'day': return toDateKey(addDays(date, direction));
    case 'week': return toDateKey(addDays(date, 7 * direction));
    case 'month': return toDateKey(addMonths(date, direction));
    case 'year': return toDateKey(addMonths(date, 12 * direction));
    default: return anchorKey;
  }
}

function weekday(date) {
  return new Date(Date.UTC(date.year, date.month - 1, date.day, 12)).getUTCDay();
}

/** German label for the selected period, e.g. "23.–29. November 2026", "Dezember 2026" or "Heute". */
export function formatPeriodLabel(period, range, todayKey) {
  if (period === 'all') return 'Seit deinem ersten Eintrag';
  const start = parseDateKey(range?.start);
  const end = parseDateKey(range?.end);
  if (!start || !end) return '';

  if (period === 'day') {
    if (range.start === todayKey) return 'Heute';
    const today = parseDateKey(todayKey);
    if (today && toDateKey(addDays(today, -1)) === range.start) return 'Gestern';
    return `${WEEKDAY_SHORT[weekday(start)]}, ${start.day}. ${MONTH_NAMES[start.month - 1]} ${start.year}`;
  }
  if (period === 'week') {
    if (start.year !== end.year) {
      return `${start.day}. ${MONTH_SHORT[start.month - 1]} ${start.year} – ${end.day}. ${MONTH_SHORT[end.month - 1]} ${end.year}`;
    }
    if (start.month !== end.month) {
      return `${start.day}. ${MONTH_SHORT[start.month - 1]} – ${end.day}. ${MONTH_SHORT[end.month - 1]} ${end.year}`;
    }
    return `${start.day}.–${end.day}. ${MONTH_NAMES[end.month - 1]} ${end.year}`;
  }
  if (period === 'month') return `${MONTH_NAMES[start.month - 1]} ${start.year}`;
  if (period === 'year') return String(start.year);
  return '';
}

/** A short German date such as "2. März 2026". */
export function formatShortDate(key) {
  const date = parseDateKey(key);
  return date ? `${date.day}. ${MONTH_NAMES[date.month - 1]} ${date.year}` : '';
}

export function canGoForward(period, range) {
  return period !== 'all' && Boolean(range) && range.is_current === false;
}

export function canGoBack(period, range, firstEntryDate) {
  if (period === 'all' || !range?.start) return false;
  if (!firstEntryDate) return false;
  return range.start > firstEntryDate;
}
