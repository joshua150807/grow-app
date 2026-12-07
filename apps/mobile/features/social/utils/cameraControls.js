/** S17a: pure helpers for the story camera (gestures, timing, captured files). */

export const FLASH_MODES = ['off', 'auto', 'on'];
/** Holding the shutter this long starts a video; a shorter press takes a photo. */
export const HOLD_TO_RECORD_MS = 250;
/** Shorter videos are dropped (Android cannot finish a file that short). */
export const MIN_VIDEO_MS = 600;
export const DOUBLE_TAP_MS = 300;
/** Waiting for Android to switch the camera into video mode. */
export const MODE_SWITCH_TIMEOUT_MS = 1500;

const clamp01 = (value) => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));

export function nextFlash(mode) {
  const index = FLASH_MODES.indexOf(mode);
  return FLASH_MODES[(index + 1) % FLASH_MODES.length];
}

/**
 * iOS keeps photo output in video mode, so the camera can stay in video mode and both tap and
 * hold work at once. Android binds either photo or video, so it switches when the hold starts.
 */
export function recordingPlan(os) {
  return { alwaysVideo: os === 'ios' };
}

/** Sliding the finger up while recording zooms in (half the screen height = full zoom). */
export function zoomFromDrag(startY, currentY, screenHeight, baseZoom = 0) {
  const range = Math.max(1, screenHeight * 0.5);
  return clamp01(baseZoom + (startY - currentY) / range);
}

/** Two-finger pinch on the preview. */
export function pinchZoom(startDistance, distance, baseZoom = 0) {
  if (!(startDistance > 0) || !(distance > 0)) return clamp01(baseZoom);
  return clamp01(baseZoom + (distance - startDistance) / 400);
}

export function touchDistance(touches) {
  if (!Array.isArray(touches) || touches.length < 2) return 0;
  const [a, b] = touches;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
}

export function isDoubleTap(lastTapAt, now) {
  return lastTapAt > 0 && now - lastTapAt <= DOUBLE_TAP_MS;
}

/** 0..1 of the story limit, for the ring around the shutter. */
export function recordingProgress(elapsedMs, maxSeconds) {
  return clamp01(elapsedMs / (maxSeconds * 1000));
}

export function formatRecordingTime(elapsedMs) {
  const seconds = Math.max(0, Math.floor(elapsedMs / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** The camera photo in the shape the upload expects (like an expo-image-picker asset). */
export function cameraPhotoAsset(photo) {
  if (!photo?.uri) return null;
  return {
    uri: photo.uri,
    width: photo.width ?? null,
    height: photo.height ?? null,
    type: 'image',
    mimeType: 'image/jpeg',
    fileName: 'grow-camera.jpg',
    ...(photo.base64 ? { base64: photo.base64 } : {}),
    source: 'camera',
  };
}

/** Recorded video: iOS writes .mov, Android .mp4. Duration in ms like the picker reports it. */
export function cameraVideoAsset(uri, durationMs, os) {
  if (!uri) return null;
  const mov = /\.mov$/i.test(uri) || (!/\.(mp4|m4v)$/i.test(uri) && os === 'ios');
  return {
    uri,
    type: 'video',
    mimeType: mov ? 'video/quicktime' : 'video/mp4',
    fileName: mov ? 'grow-camera.mov' : 'grow-camera.mp4',
    duration: Math.max(0, Math.round(durationMs)),
    width: null,
    height: null,
    source: 'camera',
  };
}
