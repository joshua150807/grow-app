// B4: photos and albums in chats (pure helpers, tested in chatImages.test.cjs).

export const MAX_ALBUM_PHOTOS = 10;
export const IMAGE_CAPTION_MAX_LENGTH = 1000;
const UPLOAD_CONCURRENCY = 3;

/** One-line text of a photo message: "📷 Urlaub" or "📷 Foto" (the backend sends the fallback as body). */
export function imagePreviewText(body) {
  const clean = String(body ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return '📷 Foto';
  return clean.startsWith('📷') ? clean : `📷 ${clean}`;
}

/**
 * Grid of an album bubble, like WhatsApp: 1 photo big, 2 side by side, 3 as one big over two,
 * 4 and more as 2×2 with "+N" on the last tile.
 */
export function albumLayout(count) {
  const total = Math.max(0, Math.min(Number(count) || 0, MAX_ALBUM_PHOTOS));
  if (total <= 0) return { rows: [], extra: 0 };
  if (total === 1) return { rows: [[0]], extra: 0 };
  if (total === 2) return { rows: [[0, 1]], extra: 0 };
  if (total === 3) return { rows: [[0], [1, 2]], extra: 0 };
  return { rows: [[0, 1], [2, 3]], extra: total - 4 };
}

/** Size of a single photo in the bubble: keeps the aspect ratio within the given box. */
export function singleImageSize(width, height, { maxWidth, maxHeight, minHeight }) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return { width: maxWidth, height: maxWidth * 0.75 };
  const ratio = h / w;
  let outWidth = maxWidth;
  let outHeight = maxWidth * ratio;
  if (outHeight > maxHeight) {
    outHeight = maxHeight;
    outWidth = Math.max(maxHeight / ratio, maxWidth * 0.6);
  }
  return { width: Math.round(outWidth), height: Math.round(Math.max(outHeight, minHeight)) };
}

export function assetKey(asset) {
  return asset?.assetId ?? asset?.uri ?? null;
}

/** Adds picked photos to the selection: no duplicates, at most 10 in total. */
export function mergePickedAssets(current, picked, limit = MAX_ALBUM_PHOTOS) {
  const list = Array.isArray(current) ? [...current] : [];
  const keys = new Set(list.map(assetKey));
  for (const asset of Array.isArray(picked) ? picked : []) {
    const key = assetKey(asset);
    if (!key || keys.has(key) || list.length >= limit) continue;
    if (asset.type && asset.type !== 'image') continue;
    keys.add(key);
    list.push(asset);
  }
  return list;
}

/** Local photos of an optimistic message, shown from the device until the server copy arrives. */
export function localImages(assets) {
  return (Array.isArray(assets) ? assets : []).map((asset, index) => ({
    id: `local:${assetKey(asset) ?? index}`,
    url: asset.uri,
    thumbUrl: asset.uri,
    width: Number.isFinite(asset.width) ? asset.width : null,
    height: Number.isFinite(asset.height) ? asset.height : null,
    state: 'visible',
    local: true,
  }));
}

/**
 * Uploads the photos of one album (3 at a time). Finished uploads are kept in `done`
 * (index → upload id), so a retry only sends what is missing. Photos the automatic check
 * blocks are dropped and counted; any other error stops and is thrown.
 */
export async function uploadAlbum(assets, { uploadOne, done = new Map(), blocked = new Set(), onProgress = null, concurrency = UPLOAD_CONCURRENCY }) {
  const list = Array.isArray(assets) ? assets : [];
  const queue = list.map((_, index) => index).filter((index) => !done.has(index) && !blocked.has(index));
  const report = () => onProgress?.({ done: done.size + blocked.size, total: list.length });
  let failure = null;

  async function worker() {
    while (queue.length && !failure) {
      const index = queue.shift();
      try {
        const upload = await uploadOne(list[index]);
        done.set(index, upload.id);
      } catch (error) {
        if (error?.code === 'MEDIA_BLOCKED') blocked.add(index);
        else if (!failure) failure = error;
      }
      report();
    }
  }

  report();
  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(queue.length, 1)) }, worker));
  if (failure) throw failure;
  const uploadIds = list.map((_, index) => done.get(index)).filter(Boolean);
  return { uploadIds, blockedCount: blocked.size, keptIndexes: list.map((_, index) => index).filter((index) => done.has(index)) };
}

/** Notice after sending when some photos were not allowed. */
export function blockedNotice(blockedCount, total) {
  if (!blockedCount) return null;
  if (blockedCount >= total) {
    return total === 1
      ? 'Dieses Foto verstößt gegen die Community-Regeln und wurde nicht gesendet.'
      : 'Diese Fotos verstoßen gegen die Community-Regeln und wurden nicht gesendet.';
  }
  return blockedCount === 1
    ? '1 Foto verstößt gegen die Community-Regeln und wurde nicht gesendet.'
    : `${blockedCount} Fotos verstoßen gegen die Community-Regeln und wurden nicht gesendet.`;
}

/** Photos the viewer can page through (removed ones are skipped). */
export function viewableImages(images) {
  return (Array.isArray(images) ? images : []).filter((image) => image.state !== 'removed' && image.url);
}
