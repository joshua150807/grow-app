/**
 * S17e: the order of people in the story viewer. The story row stores its order under a token and
 * passes the token as a route param; a profile or chat opens the viewer without one and so never
 * inherits an old order.
 */

let stored = { token: null, ids: [] };
let counter = 0;

/** Own story first (if there is one), then the others in row order. */
export function trayQueue(items) {
  if (!Array.isArray(items)) return [];
  const ids = [];
  const own = items.find((item) => item?.isOwn);
  if (own?.author?.id) ids.push(own.author.id);
  for (const item of items) {
    if (!item?.isOwn && item?.author?.id && !ids.includes(item.author.id)) ids.push(item.author.id);
  }
  return ids;
}

/** Stores the order (only the latest one is kept) and returns its token for the route. */
export function setStoryQueue(ids) {
  counter += 1;
  stored = { token: `q${counter}`, ids: Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : [] };
  return stored.token;
}

/** The stored order for this token if it contains the opened person, otherwise none. */
export function getStoryQueue(token, userId) {
  if (!token || token !== stored.token || !userId || !stored.ids.includes(userId)) return [];
  return stored.ids;
}

/** The next (direction > 0) or previous person, or null at either end. */
export function neighborUser(queue, userId, direction) {
  if (!Array.isArray(queue) || !userId) return null;
  const index = queue.indexOf(userId);
  if (index < 0) return null;
  return queue[index + (direction < 0 ? -1 : 1)] ?? null;
}

export const SWIPE_LOCK_PX = 14;

/** Which gesture a drag is, once it is clear: 'horizontal', 'down' or null (still a tap). */
export function swipeAxis(dx, dy) {
  if (Math.abs(dx) > SWIPE_LOCK_PX && Math.abs(dx) > Math.abs(dy) * 1.2) return 'horizontal';
  if (dy > SWIPE_LOCK_PX && dy > Math.abs(dx) * 1.2) return 'down';
  return null;
}

/**
 * What a finished drag does: 'next' (swipe left), 'previous' (swipe right), 'close' (swipe down)
 * or null (snap back). Far enough or fast enough counts.
 */
export function swipeResult(axis, { dx = 0, dy = 0, vx = 0, vy = 0 }, width, height) {
  if (axis === 'horizontal') {
    const far = Math.abs(dx) > width * 0.25;
    const fast = Math.abs(vx) > 0.5 && Math.abs(dx) > SWIPE_LOCK_PX * 2;
    if (!far && !fast) return null;
    return dx < 0 ? 'next' : 'previous';
  }
  if (axis === 'down') {
    return dy > height * 0.18 || (vy > 0.8 && dy > SWIPE_LOCK_PX * 2) ? 'close' : null;
  }
  return null;
}
