// B6: GIFs and stickers — pure helpers (picker grid, bubble size, search delay).

export const GIF_SEARCH_DELAY_MS = 350;
export const GIF_BUBBLE_MAX = 220;
export const STICKER_BUBBLE_MAX = 160;

/**
 * Two-column masonry like WhatsApp/GIPHY: each item goes to the shorter column. Keeps the order
 * within a column. Returns [left, right] with { item, height } for a column width.
 */
export function splitGifColumns(items, columnWidth) {
  const columns = [[], []];
  const heights = [0, 0];
  for (const item of Array.isArray(items) ? items : []) {
    if (!item?.width || !item?.height) continue;
    const height = Math.round((columnWidth * item.height) / item.width);
    const target = heights[0] <= heights[1] ? 0 : 1;
    columns[target].push({ item, height });
    heights[target] += height;
  }
  return columns;
}

/** Bubble size keeping the aspect ratio; stickers smaller, very tall/wide ones clamped. */
export function gifBubbleSize(gif, max = gif?.type === 'sticker' ? STICKER_BUBBLE_MAX : GIF_BUBBLE_MAX) {
  if (!gif?.width || !gif?.height) return { width: max, height: max };
  const ratio = Math.min(2.5, Math.max(0.4, gif.width / gif.height));
  return ratio >= 1
    ? { width: max, height: Math.round(max / ratio) }
    : { width: Math.round(max * ratio), height: max };
}

/** Merges a next page into the loaded list without duplicates (GIPHY repeats items between pages). */
export function appendGifs(current, incoming) {
  const seen = new Set((current ?? []).map((item) => item.id));
  return [...(current ?? []), ...(incoming ?? []).filter((item) => item?.id && !seen.has(item.id) && seen.add(item.id))];
}

export function gifPreviewText(type) {
  return type === 'sticker' ? 'Sticker' : 'GIF';
}
