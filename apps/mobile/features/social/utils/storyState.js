/** Pure helpers for the story viewer and editor (S10, S12). */

export const IMAGE_STORY_MS = 5000;
export const MAX_STORY_MS = 30_000;
export const MAX_STORY_OVERLAYS = 12;
export const MAX_OVERLAY_TEXT = 150;
export const MAX_REPLY_LENGTH = 500;
export const MAX_HIGHLIGHT_TITLE = 30;

export const TEXT_COLORS = ['#FFFFFF', '#111111', '#E7C98A', '#FF5A5F', '#4FC3F7', '#7CD992', '#B388FF'];
export const TEXT_FONTS = ['classic', 'bold', 'serif', 'mono'];
export const TEXT_BACKGROUNDS = ['none', 'solid', 'soft'];
export const STORY_EMOJIS = ['🔥', '💪', '🏋️', '🏃', '🧘', '🥗', '💧', '😴', '✅', '🎯', '🙌', '❤️', '😂', '😮', '👏', '⭐'];

/** How long a story stays on screen: images 5 s, videos their length (capped). */
export function storyDurationMs(story) {
  if (story?.media?.kind === 'video') {
    const seconds = Number(story.media.durationSeconds);
    return Number.isFinite(seconds) && seconds > 0 ? Math.min(MAX_STORY_MS, Math.round(seconds * 1000)) : 15_000;
  }
  return IMAGE_STORY_MS;
}

/** Start at the first unseen story, like other platforms; all seen → the first one. */
export function firstUnseenIndex(stories) {
  if (!Array.isArray(stories) || stories.length === 0) return 0;
  const index = stories.findIndex((story) => !story.isOwn && !story.seenByMe);
  return index >= 0 ? index : 0;
}

/** -1 = before the first story (close or previous user), stories.length = done. */
export function stepIndex(index, direction, length) {
  const next = index + (direction < 0 ? -1 : 1);
  if (next < 0) return -1;
  if (next >= length) return length;
  return next;
}

export function clampUnit(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0.5;
  return Math.min(1, Math.max(0, number));
}

export function clampScale(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  return Math.min(4, Math.max(0.3, number));
}

export function normalizeRotation(degrees) {
  const number = Number(degrees);
  if (!Number.isFinite(number)) return 0;
  let value = number % 360;
  if (value > 180) value -= 360;
  if (value < -180) value += 360;
  return value;
}

let overlayCounter = 0;
function localId() {
  overlayCounter += 1;
  return `ov-${Date.now().toString(36)}-${overlayCounter}`;
}

export function createTextOverlay(text, { color = '#FFFFFF', font = 'classic', background = 'none' } = {}) {
  const value = `${text ?? ''}`.trim().slice(0, MAX_OVERLAY_TEXT);
  if (!value) return null;
  return { id: localId(), type: 'text', text: value, color, font, background, x: 0.5, y: 0.42, scale: 1, rotation: 0 };
}

export function createEmojiOverlay(emoji) {
  if (!emoji) return null;
  return { id: localId(), type: 'emoji', emoji, x: 0.5, y: 0.5, scale: 1.4, rotation: 0 };
}

export function addOverlay(list, overlay) {
  if (!overlay || list.length >= MAX_STORY_OVERLAYS) return list;
  return [...list, overlay];
}

export function updateOverlay(list, id, patch) {
  return list.map((item) => (item.id === id ? { ...item, ...patch } : item));
}

export function removeOverlay(list, id) {
  return list.filter((item) => item.id !== id);
}

/** Moves an overlay by a pixel delta inside a box of the given size. */
export function moveOverlay(overlay, dx, dy, width, height) {
  if (!width || !height) return overlay;
  return { ...overlay, x: clampUnit(overlay.x + dx / width), y: clampUnit(overlay.y + dy / height) };
}

const round = (value, digits = 4) => Math.round(value * 10 ** digits) / 10 ** digits;

/** What the API stores: layer data without local ids, rounded, within the API's limits. */
export function toApiOverlays(list) {
  return (Array.isArray(list) ? list : []).slice(0, MAX_STORY_OVERLAYS).map((item) => {
    const base = { x: round(clampUnit(item.x)), y: round(clampUnit(item.y)), scale: round(clampScale(item.scale), 3), rotation: round(normalizeRotation(item.rotation), 2) };
    if (item.type === 'emoji') return { type: 'emoji', emoji: item.emoji, ...base };
    return {
      type: 'text', text: `${item.text}`.trim().slice(0, MAX_OVERLAY_TEXT),
      color: item.color, background: item.background, font: item.font, ...base,
    };
  }).filter((item) => (item.type === 'emoji' ? Boolean(item.emoji) : Boolean(item.text)));
}

/** "noch 5 Std." for own stories; '' once expired. */
export function timeLeftLabel(expiresAt, now = Date.now(), parse = (value) => Date.parse(value)) {
  const time = parse(expiresAt);
  if (!Number.isFinite(time)) return '';
  const minutes = Math.floor((time - now) / 60000);
  if (minutes <= 0) return '';
  if (minutes < 60) return `noch ${minutes} Min.`;
  return `noch ${Math.floor(minutes / 60)} Std.`;
}

/** Selection in the archive (for highlights), in tap order. */
export function toggleSelection(selected, id) {
  return selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id];
}
