// Small shared store for the community inbox (tab badge + conversation list refresh).
let unreadCount = 0;
const unreadListeners = new Set();
const changeListeners = new Set();

export function getInboxUnreadCount() {
  return unreadCount;
}

export function setInboxUnreadCount(value) {
  const next = Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  if (next === unreadCount) return;
  unreadCount = next;
  unreadListeners.forEach((listener) => listener(unreadCount));
}

export function subscribeInboxUnread(listener) {
  unreadListeners.add(listener);
  return () => unreadListeners.delete(listener);
}

/** Notifies screens (e.g. the conversation list) that the inbox changed. */
export function emitInboxChanged() {
  changeListeners.forEach((listener) => listener());
}

export function subscribeInboxChanged(listener) {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

export function resetInboxStore() {
  setInboxUnreadCount(0);
}
