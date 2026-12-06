export const MAX_POST_IMAGES = 10;
export const MAX_CAPTION_LENGTH = 2200;

/** Stable key for a picked asset; the picker's assetId is missing for some sources. */
export function assetKey(asset) {
  return asset?.assetId || asset?.uri || '';
}

/** Appends newly picked assets, drops duplicates and caps the list at `max`. */
export function mergeSelection(current, picked, max = MAX_POST_IMAGES) {
  const seen = new Set(current.map(assetKey));
  const next = [...current];
  for (const asset of picked ?? []) {
    const key = assetKey(asset);
    if (!key || seen.has(key) || next.length >= max) continue;
    seen.add(key);
    next.push(asset);
  }
  return next;
}

/** Moves the asset at `from` one step left or right (for reordering the carousel). */
export function moveItem(list, from, direction) {
  const to = from + direction;
  if (from < 0 || from >= list.length || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function captionRemaining(caption) {
  return MAX_CAPTION_LENGTH - (caption ?? '').length;
}
