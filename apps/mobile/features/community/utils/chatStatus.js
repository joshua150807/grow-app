import { messageTimeKey } from './messageMerge';

// B1 (docs/community/b1-plan.md): read receipts, online status and "typing".
export const ACTIVE_NOW_MS = 2 * 60_000;
const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;
export const TYPING_SEND_INTERVAL_MS = 3_000;
export const TYPING_VISIBLE_MS = 6_000;

function toMs(value) {
  const key = messageTimeKey(value);
  return key ? key / 1000 : null;
}

/**
 * Online status text: "Gerade aktiv" (≤ 2 min), "Vor X Min. aktiv" (< 1 h),
 * "Vor X Std. aktiv" (< 24 h), otherwise nothing.
 */
export function formatActivity(lastActiveAt, now = Date.now()) {
  const at = toMs(lastActiveAt);
  if (!at) return { text: null, online: false };
  const diff = Math.max(0, now - at);
  if (diff <= ACTIVE_NOW_MS) return { text: 'Gerade aktiv', online: true };
  if (diff < HOUR_MS) return { text: `Vor ${Math.floor(diff / 60_000)} Min. aktiv`, online: false };
  if (diff < DAY_MS) return { text: `Vor ${Math.floor(diff / HOUR_MS)} Std. aktiv`, online: false };
  return { text: null, online: false };
}

export function isActiveNow(lastActiveAt, now = Date.now()) {
  return formatActivity(lastActiveAt, now).online;
}

/** Receipt of an own message: 'read' (✓✓), 'sent' (✓) or null (pending, failed, deleted, system). */
export function messageReceipt(message, lastReadByOthersAt) {
  if (!message || message.status !== 'sent' || message.deleted || message.kind === 'system') return null;
  const readKey = messageTimeKey(lastReadByOthersAt);
  if (readKey && messageTimeKey(message.createdAt) <= readKey) return 'read';
  return 'sent';
}

/** Id of the newest confirmed own message (the inverted list holds the newest first). */
export function newestOwnMessageId(messages, currentUserId) {
  if (!currentUserId || !Array.isArray(messages)) return null;
  for (const message of messages) {
    if (message.status !== 'sent' || message.kind === 'system') continue;
    // Only the very newest message counts: an answer after it means it was seen anyway.
    return message.sender?.id === currentUserId && !message.deleted ? message.id : null;
  }
  return null;
}

/** Allows one "typing" signal every intervalMs. */
export function createThrottle(intervalMs = TYPING_SEND_INTERVAL_MS, now = () => Date.now()) {
  let last = -Infinity;
  return {
    shouldSend() {
      const at = now();
      if (at - last < intervalMs) return false;
      last = at;
      return true;
    },
    reset() {
      last = -Infinity;
    },
  };
}
