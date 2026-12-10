/**
 * S22d: pure helpers for the post editor (crop, filters, adjustments). No React, no native modules,
 * so they are unit tested. Colour matrices are Skia 4×5 matrices (row-major, offsets in 0..1).
 */

/** The feed shows a carousel in the aspect of its first item, clamped to this range. */
export const MIN_POST_ASPECT = 0.8;
export const MAX_POST_ASPECT = 1.91;
export const MAX_ZOOM = 5;
export const ADJUST_RANGE = 100;

export const POST_ASPECTS = [
  { id: 'original', label: 'Original' },
  { id: 'square', label: '1:1', value: 1 },
  { id: 'portrait', label: '4:5', value: 0.8 },
  { id: 'landscape', label: '1,91:1', value: 1.91 },
];

export const ADJUSTMENTS = [
  { id: 'brightness', label: 'Helligkeit', icon: 'sunny-outline', min: -ADJUST_RANGE },
  { id: 'contrast', label: 'Kontrast', icon: 'contrast-outline', min: -ADJUST_RANGE },
  { id: 'saturation', label: 'Sättigung', icon: 'color-palette-outline', min: -ADJUST_RANGE },
  { id: 'warmth', label: 'Wärme', icon: 'thermometer-outline', min: -ADJUST_RANGE },
  { id: 'fade', label: 'Verblassen', icon: 'cloudy-outline', min: 0 },
];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);

export function clampAspect(aspect) {
  return clamp(finite(aspect, 1), MIN_POST_ASPECT, MAX_POST_ASPECT);
}

/** Aspect (width / height) of the whole post: "Original" follows the first photo, clamped like the feed. */
export function resolveAspect(aspectId, first) {
  const preset = POST_ASPECTS.find((item) => item.id === aspectId && item.value);
  if (preset) return preset.value;
  if (!first?.width || !first?.height) return 1;
  return clampAspect(first.width / first.height);
}

export function defaultEdit() {
  return { zoom: 1, cx: 0.5, cy: 0.5, filter: 'normal', strength: 100, adjust: {} };
}

function normalizedAdjust(adjust) {
  const out = {};
  for (const tool of ADJUSTMENTS) {
    const value = Math.round(clamp(finite(adjust?.[tool.id], 0), tool.min, ADJUST_RANGE));
    if (value !== 0) out[tool.id] = value;
  }
  return out;
}

/** Crop window in image pixels (floats). The crop always covers the frame and stays inside the image. */
export function cropWindow(image, aspect, edit) {
  const width = finite(image?.width, 0);
  const height = finite(image?.height, 0);
  if (width <= 0 || height <= 0) return { x: 0, y: 0, width: 0, height: 0 };
  const zoom = clamp(finite(edit?.zoom, 1), 1, MAX_ZOOM);
  let cropWidth;
  let cropHeight;
  if (width / height > aspect) {
    cropHeight = height;
    cropWidth = height * aspect;
  } else {
    cropWidth = width;
    cropHeight = width / aspect;
  }
  cropWidth /= zoom;
  cropHeight /= zoom;
  const cx = clamp(finite(edit?.cx, 0.5) * width, cropWidth / 2, width - cropWidth / 2);
  const cy = clamp(finite(edit?.cy, 0.5) * height, cropHeight / 2, height - cropHeight / 2);
  return { x: cx - cropWidth / 2, y: cy - cropHeight / 2, width: cropWidth, height: cropHeight };
}

/** Integer crop for expo-image-manipulator, never outside the image. */
export function cropRect(image, aspect, edit) {
  const window = cropWindow(image, aspect, edit);
  const maxWidth = Math.floor(finite(image?.width, 0));
  const maxHeight = Math.floor(finite(image?.height, 0));
  const width = clamp(Math.round(window.width), 1, Math.max(1, maxWidth));
  const height = clamp(Math.round(window.height), 1, Math.max(1, maxHeight));
  return {
    originX: clamp(Math.round(window.x), 0, Math.max(0, maxWidth - width)),
    originY: clamp(Math.round(window.y), 0, Math.max(0, maxHeight - height)),
    width,
    height,
  };
}

/** Where the whole image is drawn so that the crop window fills a frame of frameWidth × frameHeight. */
export function displayRect(frameWidth, frameHeight, image, aspect, edit) {
  const window = cropWindow(image, aspect, edit);
  if (!window.width) return { x: 0, y: 0, width: frameWidth, height: frameHeight };
  const factor = frameWidth / window.width;
  return {
    x: -window.x * factor,
    y: -window.y * factor,
    width: finite(image.width, 0) * factor,
    height: finite(image.height, 0) * factor,
  };
}

/** Moves the crop by a finger movement (points on screen) and returns the new, clamped edit. */
export function panEdit(edit, dx, dy, frameWidth, image, aspect) {
  const window = cropWindow(image, aspect, edit);
  if (!window.width || !frameWidth) return edit;
  const pixelsPerPoint = window.width / frameWidth;
  const next = {
    ...edit,
    cx: (window.x + window.width / 2 - dx * pixelsPerPoint) / image.width,
    cy: (window.y + window.height / 2 - dy * pixelsPerPoint) / image.height,
  };
  return clampEdit(next, image, aspect);
}

export function zoomEdit(edit, zoom, image, aspect) {
  return clampEdit({ ...edit, zoom: clamp(finite(zoom, 1), 1, MAX_ZOOM) }, image, aspect);
}

/** Pulls cx/cy back so that the crop stays inside the image (after zoom or aspect changes). */
export function clampEdit(edit, image, aspect) {
  const window = cropWindow(image, aspect, edit);
  if (!window.width) return edit;
  return {
    ...edit,
    zoom: clamp(finite(edit?.zoom, 1), 1, MAX_ZOOM),
    cx: (window.x + window.width / 2) / image.width,
    cy: (window.y + window.height / 2) / image.height,
  };
}

/** Output size for the cropped photo: the crop, shrunk to maxEdge on the long side. */
export function outputSize(crop, maxEdge) {
  const longest = Math.max(crop.width, crop.height);
  const factor = longest > maxEdge ? maxEdge / longest : 1;
  return { width: Math.max(1, Math.round(crop.width * factor)), height: Math.max(1, Math.round(crop.height * factor)) };
}

// ---- colour ------------------------------------------------------------------------------------

export const IDENTITY_MATRIX = [
  1, 0, 0, 0, 0,
  0, 1, 0, 0, 0,
  0, 0, 1, 0, 0,
  0, 0, 0, 1, 0,
];

const LUMA = [0.2126, 0.7152, 0.0722];

/** a ∘ b: first b, then a. */
export function composeMatrices(a, b) {
  const out = new Array(20).fill(0);
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 5; col += 1) {
      let sum = col === 4 ? a[row * 5 + 4] : 0;
      for (let k = 0; k < 4; k += 1) sum += a[row * 5 + k] * b[k * 5 + col];
      out[row * 5 + col] = sum;
    }
  }
  return out;
}

export function mixMatrices(from, to, amount) {
  const t = clamp(finite(amount, 1), 0, 1);
  return from.map((value, index) => value + (to[index] - value) * t);
}

function scaleOffset(scale, offset) {
  return [
    scale, 0, 0, 0, offset,
    0, scale, 0, 0, offset,
    0, 0, scale, 0, offset,
    0, 0, 0, 1, 0,
  ];
}

export function brightnessMatrix(amount) {
  return scaleOffset(1, amount * 0.25);
}

export function contrastMatrix(amount) {
  const scale = 1 + amount * 0.5;
  return scaleOffset(scale, (1 - scale) / 2);
}

export function saturationMatrix(amount) {
  const s = 1 + amount;
  const [r, g, b] = LUMA.map((weight) => weight * (1 - s));
  return [
    r + s, g, b, 0, 0,
    r, g + s, b, 0, 0,
    r, g, b + s, 0, 0,
    0, 0, 0, 1, 0,
  ];
}

export function warmthMatrix(amount) {
  return [
    1 + amount * 0.12, 0, 0, 0, amount * 0.03,
    0, 1 + amount * 0.02, 0, 0, 0,
    0, 0, 1 - amount * 0.12, 0, -amount * 0.03,
    0, 0, 0, 1, 0,
  ];
}

export function fadeMatrix(amount) {
  const t = clamp(amount, 0, 1);
  return scaleOffset(1 - t * 0.3, t * 0.14);
}

const SEPIA = [
  0.393, 0.769, 0.189, 0, 0,
  0.349, 0.686, 0.168, 0, 0,
  0.272, 0.534, 0.131, 0, 0,
  0, 0, 0, 1, 0,
];

function chain(...matrices) {
  return matrices.reduce((acc, matrix) => composeMatrices(matrix, acc), IDENTITY_MATRIX);
}

/** Grow's own filter presets (names and looks are ours). Each is a fixed matrix. */
export const POST_FILTERS = [
  { id: 'normal', label: 'Normal', matrix: IDENTITY_MATRIX },
  { id: 'gold', label: 'Gold', matrix: chain(warmthMatrix(0.55), saturationMatrix(0.12), contrastMatrix(0.08)) },
  { id: 'morgen', label: 'Morgen', matrix: chain(brightnessMatrix(0.25), contrastMatrix(-0.15), warmthMatrix(0.3)) },
  { id: 'fokus', label: 'Fokus', matrix: chain(contrastMatrix(0.3), saturationMatrix(0.3)) },
  { id: 'frisch', label: 'Frisch', matrix: chain(brightnessMatrix(0.12), saturationMatrix(0.2), warmthMatrix(-0.4)) },
  { id: 'nacht', label: 'Nacht', matrix: chain(brightnessMatrix(-0.15), contrastMatrix(0.2), warmthMatrix(-0.6), saturationMatrix(-0.2)) },
  { id: 'vintage', label: 'Vintage', matrix: chain(saturationMatrix(-0.35), warmthMatrix(0.45), fadeMatrix(0.7)) },
  { id: 'sepia', label: 'Sepia', matrix: chain(SEPIA, contrastMatrix(0.05)) },
  { id: 'klassik', label: 'Klassik', matrix: chain(saturationMatrix(-1), contrastMatrix(0.1)) },
  { id: 'kontrast', label: 'Kontrast', matrix: chain(saturationMatrix(-1), contrastMatrix(0.55), brightnessMatrix(-0.05)) },
];

export function filterById(id) {
  return POST_FILTERS.find((filter) => filter.id === id) ?? POST_FILTERS[0];
}

/** The complete colour matrix of an edit: filter (at its strength), then the adjustments. */
export function editMatrix(edit) {
  const filter = filterById(edit?.filter);
  const strength = clamp(finite(edit?.strength, 100), 0, 100) / 100;
  const adjust = normalizedAdjust(edit?.adjust);
  const steps = [mixMatrices(IDENTITY_MATRIX, filter.matrix, strength)];
  if (adjust.brightness) steps.push(brightnessMatrix(adjust.brightness / ADJUST_RANGE));
  if (adjust.contrast) steps.push(contrastMatrix(adjust.contrast / ADJUST_RANGE));
  if (adjust.saturation) steps.push(saturationMatrix(adjust.saturation / ADJUST_RANGE));
  if (adjust.warmth) steps.push(warmthMatrix(adjust.warmth / ADJUST_RANGE));
  if (adjust.fade) steps.push(fadeMatrix(adjust.fade / ADJUST_RANGE));
  return chain(...steps);
}

export function hasColorEdit(edit) {
  const filter = filterById(edit?.filter);
  const strength = clamp(finite(edit?.strength, 100), 0, 100);
  return (filter.id !== 'normal' && strength > 0) || Object.keys(normalizedAdjust(edit?.adjust)).length > 0;
}

/** True when the photo must be re-rendered: it is cropped/zoomed or has a filter or adjustment. */
export function needsProcessing(image, aspect, edit) {
  const crop = cropRect(image, aspect, edit);
  const cropped = crop.originX !== 0 || crop.originY !== 0
    || crop.width < Math.floor(finite(image?.width, 0)) - 1
    || crop.height < Math.floor(finite(image?.height, 0)) - 1;
  return cropped || hasColorEdit(edit);
}

/**
 * Stable string of everything that changes the output; uploads are cached per asset and signature,
 * so a photo is only processed and uploaded again when its edit actually changed.
 */
export function editSignature(image, aspect, edit, { canFilter = true } = {}) {
  const crop = cropRect(image, aspect, edit);
  const parts = [crop.originX, crop.originY, crop.width, crop.height];
  if (canFilter && hasColorEdit(edit)) {
    const adjust = normalizedAdjust(edit?.adjust);
    parts.push(filterById(edit?.filter).id, Math.round(clamp(finite(edit?.strength, 100), 0, 100)));
    for (const tool of ADJUSTMENTS) parts.push(adjust[tool.id] ?? 0);
  }
  return parts.join(':');
}

/** Copies filter + adjustments (not the crop) to every photo, like "auf alle anwenden". */
export function applyLookToAll(edits, source) {
  const look = { filter: source?.filter ?? 'normal', strength: source?.strength ?? 100, adjust: { ...(source?.adjust ?? {}) } };
  const out = {};
  for (const [key, edit] of Object.entries(edits ?? {})) out[key] = { ...edit, ...look, adjust: { ...look.adjust } };
  return out;
}

/** Sets one adjustment (clamped to the tool's range). */
export function setAdjust(edit, id, value) {
  const tool = ADJUSTMENTS.find((item) => item.id === id);
  if (!tool) return edit;
  return { ...edit, adjust: { ...(edit?.adjust ?? {}), [id]: Math.round(clamp(finite(value, 0), tool.min, ADJUST_RANGE)) } };
}

/** Slider position 0..1 → adjustment value for a tool, and back. */
export function sliderToAdjust(id, position) {
  const tool = ADJUSTMENTS.find((item) => item.id === id);
  const p = clamp(finite(position, 0), 0, 1);
  if (!tool) return 0;
  return Math.round(tool.min + (ADJUST_RANGE - tool.min) * p);
}

export function adjustToSlider(id, value) {
  const tool = ADJUSTMENTS.find((item) => item.id === id);
  if (!tool) return 0;
  return (clamp(finite(value, 0), tool.min, ADJUST_RANGE) - tool.min) / (ADJUST_RANGE - tool.min);
}
