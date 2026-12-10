// B3: pinned, muted and archived chats in one's own chat list (docs/community/b3-plan.md).

export const MAX_PINNED_CHATS = 3;

const HOUR_MS = 60 * 60 * 1000;

/** "Stummschalten" choices in the chat list. `forever` maps to the backend's 'forever'. */
export const MUTE_OPTIONS = [
  { key: '8h', label: '8 Stunden', durationMs: 8 * HOUR_MS },
  { key: '1w', label: '1 Woche', durationMs: 7 * 24 * HOUR_MS },
  { key: 'forever', label: 'Immer', durationMs: null },
];

/** The muted_until value the API expects for a choice ('forever' or an ISO time). */
export function mutedUntilFor(optionKey, now = Date.now()) {
  const option = MUTE_OPTIONS.find((item) => item.key === optionKey);
  if (!option) return null;
  if (option.durationMs === null) return 'forever';
  return new Date(now + option.durationMs).toISOString();
}

/** True while notifications are off (muted_until in the future or "infinity"). */
export function isMutedNow(conversation, now = Date.now()) {
  if (!conversation) return false;
  const until = conversation.mutedUntil;
  if (until === 'infinity' || until === 'forever') return true;
  if (until) {
    const time = Date.parse(until);
    if (Number.isFinite(time)) return time > now;
  }
  return conversation.muted === true;
}

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Short hint for a timed mute, e.g. "Stumm bis 18:30" / "Stumm bis Mi., 17.12.". Null for "Immer". */
export function mutedUntilLabel(mutedUntil, now = Date.now()) {
  if (!mutedUntil || mutedUntil === 'infinity' || mutedUntil === 'forever') return null;
  const time = Date.parse(mutedUntil);
  if (!Number.isFinite(time) || time <= now) return null;
  const date = new Date(time);
  const pad = (value) => String(value).padStart(2, '0');
  if (sameDay(date, new Date(now))) return `Stumm bis ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const weekday = ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'][date.getDay()];
  return `Stumm bis ${weekday}, ${pad(date.getDate())}.${pad(date.getMonth() + 1)}.`;
}

/** Open message requests (either direction) can be neither pinned nor archived. */
export function canChangeChatState(conversation) {
  if (!conversation || conversation.removed) return false;
  return conversation.request?.status !== 'pending';
}

export function countPinned(conversations) {
  return (conversations ?? []).filter((item) => item?.pinned).length;
}

/** True when pinning one more chat would pass the limit (the backend checks too). */
export function pinLimitReached(conversations, conversationId) {
  const target = (conversations ?? []).find((item) => item?.id === conversationId);
  if (target?.pinned) return false;
  return countPinned(conversations) >= MAX_PINNED_CHATS;
}

function sortTime(conversation) {
  const time = Date.parse(conversation?.lastMessage?.createdAt ?? conversation?.createdAt ?? '');
  return Number.isFinite(time) ? time : 0;
}

/** Pinned chats on top (most recently pinned first), then the rest by last message. */
export function sortMainList(conversations) {
  const pinned = [];
  const rest = [];
  (conversations ?? []).forEach((item, index) => {
    (item.pinned ? pinned : rest).push({ item, index });
  });
  const byPin = (a, b) => (Date.parse(b.item.pinnedAt ?? '') || 0) - (Date.parse(a.item.pinnedAt ?? '') || 0) || a.index - b.index;
  const byTime = (a, b) => sortTime(b.item) - sortTime(a.item) || a.index - b.index;
  return [...pinned.sort(byPin), ...rest.sort(byTime)].map((entry) => entry.item);
}

/**
 * Applies a pin/archive change the way the backend does: archiving unpins, pinning
 * unarchives. Returns the patched conversation.
 */
export function applyChatState(conversation, change, now = Date.now()) {
  if (!conversation) return conversation;
  let { pinned = false, archived = false, pinnedAt = null } = conversation;
  if (change.archived === true) {
    archived = true;
    pinned = false;
  } else if (change.archived === false) {
    archived = false;
  }
  if (change.pinned === true) {
    if (!pinned) pinnedAt = new Date(now).toISOString();
    pinned = true;
    archived = false;
  } else if (change.pinned === false) {
    pinned = false;
  }
  return { ...conversation, pinned, archived, pinnedAt: pinned ? pinnedAt : null };
}

/** Whether a chat belongs in the given list after a change ('main' or 'archived'). */
export function belongsToView(conversation, view) {
  return view === 'archived' ? conversation?.archived === true : conversation?.archived !== true;
}

/** "Archivierte Chats" row text, e.g. "3 Chats · 1 ungelesen". */
export function archiveRowSubtitle(archive) {
  const count = archive?.count ?? 0;
  const unread = archive?.unreadChats ?? 0;
  const chats = count === 1 ? '1 Chat' : `${count} Chats`;
  return unread > 0 ? `${chats} · ${unread} ungelesen` : chats;
}
