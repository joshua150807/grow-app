// Helpers for completing past step days. The pedometer only stored the value seen while the app was open, so a
// day could end with a too-low number (last opened at 10 am) or be missing entirely. On iOS the pedometer can be
// asked for past days, so the app fills the last completed days once per day. Pure JS, unit-tested.

export const BACKFILL_DAYS = 7;
export const BACKFILL_STORAGE_PREFIX = '@grow/steps/backfill-last-run:';

export function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/**
 * Local day ranges of the last `days` completed days (yesterday first), each from local midnight to the next
 * local midnight. Built from calendar fields, so days around daylight saving changes keep 23 or 25 hours.
 */
export function buildBackfillRanges(now = new Date(), days = BACKFILL_DAYS) {
  const ranges = [];
  for (let offset = 1; offset <= days; offset += 1) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset, 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset + 1, 0, 0, 0, 0);
    ranges.push({ dateKey: localDateKey(start), start, end });
  }
  return ranges;
}

/** The backfill runs at most once per local day and user. */
export function shouldRunBackfill(lastRunKey, todayKey) {
  return typeof todayKey === 'string' && lastRunKey !== todayKey;
}

/**
 * Rows to write: only measured days (> 0 steps) whose new value is higher than the stored one. A fluctuating
 * sensor value never shrinks a stored day.
 */
export function selectStepUpdates(measured, stored) {
  const existing = new Map((Array.isArray(stored) ? stored : []).map((row) => [row.date, Number(row.steps) || 0]));
  return (Array.isArray(measured) ? measured : [])
    .filter((entry) => Number.isInteger(entry?.steps) && entry.steps > 0 && typeof entry.dateKey === 'string')
    .filter((entry) => entry.steps > (existing.get(entry.dateKey) ?? 0))
    .map((entry) => ({ date: entry.dateKey, steps: entry.steps }));
}
