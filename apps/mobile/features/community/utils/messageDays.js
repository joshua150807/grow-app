function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function toDate(value) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

/** "Heute", "Gestern", the weekday within the last week, otherwise "3. Dezember" (plus year if different). */
export function formatDayLabel(value, now = new Date()) {
  const date = toDate(value);
  if (!date) return '';
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86400000);
  if (days === 0) return 'Heute';
  if (days === 1) return 'Gestern';
  if (days > 1 && days < 7) return date.toLocaleDateString('de-DE', { weekday: 'long' });
  return date.toLocaleDateString('de-DE', {
    day: 'numeric',
    month: 'long',
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
}

export function isSameDay(a, b) {
  const first = toDate(a);
  const second = toDate(b);
  return Boolean(first && second && startOfDay(first) === startOfDay(second));
}

/**
 * For an inverted chat list (newest first): whether the message at `index` starts a new day,
 * i.e. the day separator belongs above it.
 */
export function startsNewDay(messages, index) {
  const older = messages[index + 1];
  if (!older) return true;
  return !isSameDay(messages[index].createdAt, older.createdAt);
}

function senderKey(message) {
  if (!message || message.kind === 'system') return null;
  return message.sender?.id ?? (message.status !== 'sent' ? 'me' : null);
}

/**
 * Position of a message within a run of messages from the same sender on the same day
 * (inverted list): `first` = top of the run (name is shown), `last` = bottom (avatar is shown).
 */
export function runPosition(messages, index) {
  const message = messages[index];
  const key = senderKey(message);
  const newer = messages[index - 1];
  const older = messages[index + 1];
  const sameAsOlder = Boolean(key) && senderKey(older) === key && isSameDay(message.createdAt, older?.createdAt);
  const sameAsNewer = Boolean(key) && senderKey(newer) === key && isSameDay(message.createdAt, newer?.createdAt);
  return { first: !sameAsOlder, last: !sameAsNewer };
}
