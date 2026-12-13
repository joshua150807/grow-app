const TIMESTAMP_PATTERN = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}(?::?\d{2})?)?$/;

/**
 * Microsecond sort key for Postgres timestamptz text ("2026-12-01 10:00:00.123456+00")
 * and ISO strings. Number is safe: ~1.8e15 < 2^53.
 */
export function messageTimeKey(value) {
  if (typeof value !== 'string') return 0;
  const match = TIMESTAMP_PATTERN.exec(value.trim());
  if (!match) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed * 1000 : 0;
  }

  const [, date, time, fraction = '', rawOffset = 'Z'] = match;
  let offset = rawOffset;
  if (offset !== 'Z') {
    const digits = offset.replace(':', '');
    offset = digits.length === 3 ? `${digits}:00` : `${digits.slice(0, 3)}:${digits.slice(3)}`;
  }
  const seconds = Date.parse(`${date}T${time}${offset}`) / 1000;
  if (!Number.isFinite(seconds)) return 0;
  const micros = Number((fraction + '000000').slice(0, 6));
  return seconds * 1_000_000 + micros;
}

function isLocal(message) {
  return message.status === 'pending' || message.status === 'failed';
}

/** Newest first, as the inverted chat list expects. Local (unsent) messages stay on top. */
export function compareMessagesNewestFirst(a, b) {
  const aLocal = isLocal(a);
  const bLocal = isLocal(b);
  if (aLocal !== bLocal) return aLocal ? -1 : 1;
  if (aLocal && bLocal) return (b.localOrder ?? 0) - (a.localOrder ?? 0);

  const diff = messageTimeKey(b.createdAt) - messageTimeKey(a.createdAt);
  if (diff !== 0) return diff;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

/**
 * Merges server messages into the current list: dedupes by id, replaces optimistic
 * messages with the same clientMessageId, drops blocked senders, keeps newest first.
 */
export function mergeMessages(current, incoming, { blockedUserIds } = {}) {
  const byId = new Map();
  const confirmedClientIds = new Set();

  for (const message of incoming) {
    if (!message?.id) continue;
    if (message.clientMessageId) confirmedClientIds.add(message.clientMessageId);
  }

  for (const message of current) {
    if (isLocal(message) && message.clientMessageId && confirmedClientIds.has(message.clientMessageId)) continue;
    byId.set(message.id, message);
  }

  for (const message of incoming) {
    if (!message?.id) continue;
    byId.set(message.id, { ...byId.get(message.id), ...message });
  }

  return [...byId.values()]
    .filter((message) => !(blockedUserIds && message.sender?.id && blockedUserIds.has(message.sender.id)))
    .sort(compareMessagesNewestFirst);
}

/** Newest confirmed message, used for catch-up (after cursor) and read receipts. */
export function newestConfirmedMessage(messages) {
  return messages.find((message) => !isLocal(message) && message.cursor) ?? null;
}

/** Oldest confirmed message, used for loading older pages (before cursor). */
export function oldestConfirmedMessage(messages) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (!isLocal(message) && message.cursor) return message;
  }
  return null;
}

export function createOptimisticMessage({ clientMessageId, body, sender, localOrder, replyTo = null, now = new Date() }) {
  return {
    id: `local:${clientMessageId}`,
    conversationId: null,
    sender,
    kind: 'text',
    body,
    video: null,
    systemEvent: null,
    clientMessageId,
    createdAt: now.toISOString(),
    cursor: null,
    deleted: false,
    status: 'pending',
    localOrder,
    replyTo,
    reactions: [],
  };
}

export function markMessageStatus(messages, clientMessageId, status) {
  return messages.map((message) => (
    message.clientMessageId === clientMessageId && isLocal(message) ? { ...message, status } : message
  ));
}

/** Applies a soft delete coming from Realtime (UPDATE) or a local delete. */
export function applyMessageDeletion(messages, messageId) {
  return messages.map((message) => (
    message.id === messageId ? { ...message, deleted: true, body: null, caption: null, images: [], video: message.video ? { ...message.video, available: false } : null } : message
  ));
}
