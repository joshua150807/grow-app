export const MAX_COMMENT_LENGTH = 1000;

/** Appends items whose id is not in the list yet (pages and fresh comments can overlap). */
export function appendUnique(current, items) {
  const seen = new Set(current.map((item) => item.id));
  return [...current, ...(items ?? []).filter((item) => item && !seen.has(item.id) && seen.add(item.id))];
}
