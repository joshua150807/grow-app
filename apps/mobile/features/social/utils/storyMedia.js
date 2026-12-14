/**
 * S22f: the photo under a story, placed like in the big story apps. A photo that is not 9:16 is shown
 * whole (over a blurred copy of itself) and can be moved and zoomed; on share the media layer is
 * rendered to a 1080×1920 picture, so the viewer (which always fills 9:16) shows exactly that.
 * Pure helpers, unit tested. A transform is { scale, tx, ty }: scale 1 = the whole photo fits,
 * tx/ty = offset of the photo centre in box widths/heights.
 */

export const STORY_ASPECT = 9 / 16;
export const STORY_RENDER_SIZE = { width: 1080, height: 1920 };
export const MIN_MEDIA_SCALE = 0.5;
export const MAX_MEDIA_ZOOM = 4;
/** Photos this close to 9:16 fill the story at once (nothing worth showing beside them). */
const NEAR_STORY_ASPECT = 0.12;
const EPSILON = 0.002;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);

function ratioOf(media) {
  const width = finite(media?.width, 0);
  const height = finite(media?.height, 0);
  return width > 0 && height > 0 ? width / height : STORY_ASPECT;
}

/** How much larger than "fits" the photo must be to fill the story. */
export function coverScale(media) {
  const ratio = ratioOf(media);
  return Math.max(ratio / STORY_ASPECT, STORY_ASPECT / ratio);
}

export function coverTransform(media) {
  return { scale: coverScale(media), tx: 0, ty: 0 };
}

/**
 * Start position: own camera shots and photos close to 9:16 fill the story (what the camera showed);
 * other gallery photos are shown whole.
 */
export function defaultTransform(media) {
  const ratio = ratioOf(media);
  if (media?.source === 'camera' || Math.abs(ratio / STORY_ASPECT - 1) <= NEAR_STORY_ASPECT) return coverTransform(media);
  return { scale: 1, tx: 0, ty: 0 };
}

export function clampTransform(transform, media) {
  const maxScale = Math.max(1, coverScale(media)) * MAX_MEDIA_ZOOM;
  return {
    scale: clamp(finite(transform?.scale, 1), MIN_MEDIA_SCALE, maxScale),
    // The photo centre stays inside the story, so it cannot be pushed out of sight.
    tx: clamp(finite(transform?.tx, 0), -0.5, 0.5),
    ty: clamp(finite(transform?.ty, 0), -0.5, 0.5),
  };
}

/** Where the photo is drawn in a box of boxWidth × boxHeight. */
export function mediaRect(transform, media, boxWidth, boxHeight) {
  const ratio = ratioOf(media);
  const fitWidth = ratio > boxWidth / boxHeight ? boxWidth : boxHeight * ratio;
  const fitHeight = fitWidth / ratio;
  const scale = finite(transform?.scale, 1);
  const width = fitWidth * scale;
  const height = fitHeight * scale;
  return {
    x: boxWidth * (0.5 + finite(transform?.tx, 0)) - width / 2,
    y: boxHeight * (0.5 + finite(transform?.ty, 0)) - height / 2,
    width,
    height,
  };
}

/** Moves by a finger delta (points) in a box; returns a clamped transform. */
export function panTransform(start, dx, dy, boxWidth, boxHeight, media) {
  return clampTransform({ ...start, tx: start.tx + dx / boxWidth, ty: start.ty + dy / boxHeight }, media);
}

export function pinchTransform(start, factor, media) {
  return clampTransform({ ...start, scale: start.scale * finite(factor, 1) }, media);
}

/** True when the photo is not simply filling the story (then it has to be rendered before upload). */
export function needsRender(transform, media) {
  const cover = coverTransform(media);
  return Math.abs(finite(transform?.scale, 1) - cover.scale) > EPSILON
    || Math.abs(finite(transform?.tx, 0)) > EPSILON
    || Math.abs(finite(transform?.ty, 0)) > EPSILON;
}

export function transformSignature(transform) {
  if (!transform) return 'none';
  return [transform.scale, transform.tx, transform.ty].map((value) => Math.round(finite(value, 0) * 1000)).join(':');
}

/** Snaps onto "fills the story" when a pinch ends close to it (easy to get back to full screen). */
export function snapToCover(transform, media) {
  const cover = coverTransform(media);
  const close = Math.abs(transform.scale - cover.scale) / cover.scale < 0.06 && Math.abs(transform.tx) < 0.03 && Math.abs(transform.ty) < 0.03;
  return close ? cover : transform;
}

// ---- text-only stories ("Erstellen") -----------------------------------------------------------

/** Backgrounds for a story without photo, in Grow's colours. [top, bottom]. */
export const CANVAS_GRADIENTS = [
  ['#2B2112', '#0B0906'],
  ['#E7C98A', '#9C8251'],
  ['#1E3A2F', '#0A1410'],
  ['#3A1F4D', '#120A18'],
  ['#4D1F1F', '#160909'],
  ['#1F2F4D', '#090E17'],
  ['#F4E7C5', '#D6C29A'],
];

export function isCanvasAsset(asset) {
  return asset?.type === 'canvas';
}

export function canvasAsset(gradient = 0) {
  return { type: 'canvas', gradient: ((gradient % CANVAS_GRADIENTS.length) + CANVAS_GRADIENTS.length) % CANVAS_GRADIENTS.length, ...STORY_RENDER_SIZE };
}

export function nextGradient(asset) {
  return canvasAsset((asset?.gradient ?? 0) + 1);
}

/** Light backgrounds get dark default text. */
export function canvasTextColor(asset) {
  const [top] = CANVAS_GRADIENTS[asset?.gradient ?? 0] ?? CANVAS_GRADIENTS[0];
  const value = parseInt(top.slice(1), 16);
  const luminance = (0.299 * ((value >> 16) & 255) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255)) / 255;
  return luminance > 0.6 ? '#111111' : '#FFFFFF';
}
