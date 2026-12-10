/** Pure helpers for the story viewer and editor (S10, S12). */
import { toApiDrawing } from './drawing';

export const IMAGE_STORY_MS = 5000;
export const MAX_STORY_MS = 30_000;
export const MAX_STORY_OVERLAYS = 20;
// S17b: sticker limits (the API checks the same).
export const MAX_STORY_MENTIONS = 10;
export const MIN_POLL_OPTIONS = 2;
export const MAX_POLL_OPTIONS = 5;
export const MAX_POLL_QUESTION = 80;
export const MAX_POLL_OPTION = 25;
export const MAX_QUESTION_PROMPT = 80;
export const MAX_ANSWER_LENGTH = 200;
export const TEXT_ALIGNS = ['center', 'left', 'right'];
export const MAX_OVERLAY_TEXT = 150;
export const MAX_REPLY_LENGTH = 500;
export const MAX_HIGHLIGHT_TITLE = 30;

export const TEXT_COLORS = ['#FFFFFF', '#111111', '#E7C98A', '#FF5A5F', '#FF9F43', '#FFD93D', '#7CD992', '#4FC3F7', '#3D5AFE', '#B388FF', '#FF6FB5', '#8D6E63'];
export const TEXT_FONTS = ['classic', 'bold', 'serif', 'mono'];
export const TEXT_BACKGROUNDS = ['none', 'solid', 'soft'];
export const STORY_EMOJIS = [
  '🔥', '💪', '🏋️', '🏃', '🧘', '🥗', '💧', '😴', '✅', '🎯', '🙌', '❤️', '😂', '😮', '👏', '⭐',
  '😍', '🥳', '😎', '🤩', '🥹', '😅', '🤔', '😤', '🙏', '💯', '⚡', '🚀', '🌱', '🌞', '🌙', '🏆',
  '🥇', '📈', '🧠', '💡', '📚', '☕', '🍎', '🥑', '🚴', '🏊', '⚽', '🎵', '📍', '🎉', '💚', '👀',
];
/** Text size in the editor (overlay scale). */
export const MIN_TEXT_SCALE = 0.6;
export const MAX_TEXT_SCALE = 2.6;
/** How close (in box units) a dragged layer must come to the centre lines to snap onto them. */
export const SNAP_DISTANCE = 0.02;
/** Layers dropped on the bin (bottom centre of the story) are removed. */
export const BIN_ZONE_Y = 0.92;
export const BIN_ZONE_X = 0.2;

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

export function createTextOverlay(text, { color = '#FFFFFF', font = 'classic', background = 'none', align = 'center', scale = 1 } = {}) {
  const value = `${text ?? ''}`.trim().slice(0, MAX_OVERLAY_TEXT);
  if (!value) return null;
  return { id: localId(), type: 'text', text: value, color, font, background, align, x: 0.5, y: 0.42, scale: clampScale(scale), rotation: 0 };
}

/** Editor: a value within SNAP_DISTANCE of the centre line snaps onto it. */
export function snapToCenter(value) {
  const number = clampUnit(value);
  return Math.abs(number - 0.5) <= SNAP_DISTANCE + 1e-9 ? 0.5 : number;
}

/** Editor: a drag patch with x/y snapped onto the centre lines; `snapped` says which ones. */
export function snapDrag(patch) {
  if (!patch || (patch.x === undefined && patch.y === undefined)) return { patch, snapped: { x: false, y: false } };
  const next = { ...patch };
  if (patch.x !== undefined) next.x = snapToCenter(patch.x);
  if (patch.y !== undefined) next.y = snapToCenter(patch.y);
  return { patch: next, snapped: { x: next.x === 0.5, y: next.y === 0.5 } };
}

/** Editor: whether a dragged layer is over the bin at the bottom centre. */
export function isOverBin(overlay) {
  if (!overlay) return false;
  return clampUnit(overlay.y) >= BIN_ZONE_Y && Math.abs(clampUnit(overlay.x) - 0.5) <= BIN_ZONE_X;
}

/** Text size slider (0 = bottom, 1 = top) ↔ overlay scale. */
export function sliderToTextScale(position) {
  const value = Math.min(1, Math.max(0, Number(position) || 0));
  return Math.round((MIN_TEXT_SCALE + value * (MAX_TEXT_SCALE - MIN_TEXT_SCALE)) * 100) / 100;
}

export function textScaleToSlider(scale) {
  const value = Number(scale);
  if (!Number.isFinite(value)) return textScaleToSlider(1);
  return Math.min(1, Math.max(0, (value - MIN_TEXT_SCALE) / (MAX_TEXT_SCALE - MIN_TEXT_SCALE)));
}

/** S17b: "07:45" in the author's local time. */
export function timeLabel(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function createTimeOverlay(date = new Date()) {
  return { id: localId(), type: 'time', label: timeLabel(date), style: 'digital', x: 0.5, y: 0.3, scale: 1.2, rotation: 0 };
}

export function createMentionOverlay(user) {
  if (!user?.id || !user?.username) return null;
  return { id: localId(), type: 'mention', userId: user.id, username: user.username, x: 0.5, y: 0.55, scale: 1, rotation: 0 };
}

/** Empty answers are dropped; null with fewer than two. */
export function createPollOverlay(question, options) {
  const clean = (Array.isArray(options) ? options : [])
    .map((option) => `${option ?? ''}`.trim().slice(0, MAX_POLL_OPTION))
    .filter(Boolean)
    .slice(0, MAX_POLL_OPTIONS);
  if (clean.length < MIN_POLL_OPTIONS) return null;
  return { id: localId(), type: 'poll', question: `${question ?? ''}`.trim().slice(0, MAX_POLL_QUESTION), options: clean, x: 0.5, y: 0.6, scale: 1, rotation: 0 };
}

export function createQuestionOverlay(prompt) {
  const value = `${prompt ?? ''}`.trim().slice(0, MAX_QUESTION_PROMPT);
  if (!value) return null;
  return { id: localId(), type: 'question', prompt: value, x: 0.5, y: 0.6, scale: 1, rotation: 0 };
}

/** Why a sticker cannot be added right now (null = it can). */
export function stickerProblem(list, type, userId = null) {
  if (list.length >= MAX_STORY_OVERLAYS) return `Höchstens ${MAX_STORY_OVERLAYS} Ebenen pro Story.`;
  if (type === 'poll' && list.some((item) => item.type === 'poll')) return 'Pro Story geht eine Umfrage.';
  if (type === 'question' && list.some((item) => item.type === 'question')) return 'Pro Story geht ein Frage-Sticker.';
  if (type === 'mention') {
    const mentions = list.filter((item) => item.type === 'mention');
    if (mentions.length >= MAX_STORY_MENTIONS) return `Höchstens ${MAX_STORY_MENTIONS} Erwähnungen pro Story.`;
    if (userId && mentions.some((item) => item.userId === userId)) return 'Diese Person ist schon erwähnt.';
  }
  return null;
}

/** Whole percentages that add up to 100 (largest remainder); all 0 without votes. */
export function pollPercentages(counts) {
  const values = (Array.isArray(counts) ? counts : []).map((value) => Math.max(0, Number(value) || 0));
  const total = values.reduce((sum, value) => sum + value, 0);
  if (total === 0) return values.map(() => 0);
  const raw = values.map((value) => (value * 100) / total);
  const floors = raw.map(Math.floor);
  let rest = 100 - floors.reduce((sum, value) => sum + value, 0);
  const order = raw.map((value, index) => [value - floors[index], index]).sort((a, b) => b[0] - a[0]);
  for (const [, index] of order) {
    if (rest <= 0) break;
    floors[index] += 1;
    rest -= 1;
  }
  return floors;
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
    // S17b-2: a drawing covers the whole story and has no position of its own.
    if (item.type === 'drawing') return { type: 'drawing', strokes: toApiDrawing(item.strokes) };
    const base = { x: round(clampUnit(item.x)), y: round(clampUnit(item.y)), scale: round(clampScale(item.scale), 3), rotation: round(normalizeRotation(item.rotation), 2) };
    switch (item.type) {
      case 'emoji': return { type: 'emoji', emoji: item.emoji, ...base };
      case 'time': return { type: 'time', label: item.label, style: item.style === 'pill' ? 'pill' : 'digital', ...base };
      case 'mention': return { type: 'mention', user_id: item.userId, username: item.username, ...base };
      case 'poll': return { type: 'poll', question: `${item.question ?? ''}`.trim(), options: item.options, ...base };
      case 'question': return { type: 'question', prompt: `${item.prompt ?? ''}`.trim(), ...base };
      default: return {
        type: 'text', text: `${item.text}`.trim().slice(0, MAX_OVERLAY_TEXT),
        color: item.color, background: item.background, font: item.font,
        // Older APIs know no alignment: only sent when it is not the default.
        ...(item.align && item.align !== 'center' ? { align: item.align } : {}),
        ...base,
      };
    }
  }).filter((item) => {
    switch (item.type) {
      case 'emoji': return Boolean(item.emoji);
      case 'time': return /^([01]\d|2[0-3]):[0-5]\d$/.test(item.label ?? '');
      case 'mention': return Boolean(item.user_id && item.username);
      case 'poll': return Array.isArray(item.options) && item.options.length >= MIN_POLL_OPTIONS;
      case 'question': return Boolean(item.prompt);
      case 'drawing': return item.strokes.length > 0;
      default: return Boolean(item.text);
    }
  });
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
