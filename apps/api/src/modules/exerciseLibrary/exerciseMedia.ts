import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';

/**
 * Upload rules for exercise images and videos (used by the exercise:media script).
 * Source files may be large; the script shrinks them (see exerciseMediaProcessing.ts), so the
 * app only ever loads small files: a ~30 KB thumbnail in cards and lists, ~150 KB on the detail
 * page and a 720p video of a few MB.
 */
export const EXERCISE_MEDIA = {
  image: { maxBytes: 30 * 1024 * 1024, types: { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' } },
  video: { maxBytes: 500 * 1024 * 1024, types: { '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.m4v': 'video/mp4' } },
} as const;
export type ExerciseMediaKind = keyof typeof EXERCISE_MEDIA;

/** The files are never changed in place (every upload gets a new key), so apps may cache them forever. */
export const MEDIA_CACHE_CONTROL = 'public, max-age=31536000, immutable';

const SYSTEM_KEY = /^[a-z0-9_]{2,80}$/;
const IMAGE_KEY = /^(exercises\/[a-z0-9_]{2,80}\/)image-([0-9a-f]{8})\.webp$/;

export function isSystemKey(value: string): boolean {
  return SYSTEM_KEY.test(value);
}

export function mediaKindOf(fileName: string): ExerciseMediaKind | null {
  const ext = extname(fileName).toLowerCase();
  if (ext in EXERCISE_MEDIA.image.types) return 'image';
  if (ext in EXERCISE_MEDIA.video.types) return 'video';
  return null;
}

/** Error message for a source file that cannot be used, else null. */
export function checkMediaFile(kind: ExerciseMediaKind, fileName: string, size: number): string | null {
  if (mediaKindOf(fileName) !== kind) {
    return `${kind}: unsupported file type ${extname(fileName) || '(none)'}; allowed: ${Object.keys(EXERCISE_MEDIA[kind].types).join(', ')}`;
  }
  if (size <= 0) return `${kind}: file is empty`;
  if (size > EXERCISE_MEDIA[kind].maxBytes) {
    return `${kind}: file is larger than ${Math.round(EXERCISE_MEDIA[kind].maxBytes / 1024 / 1024)} MB`;
  }
  return null;
}

/**
 * Keys of one upload. A new id per upload, so cached links of the old file never show the new
 * one. The thumbnail sits next to the image under the same id (see thumbKeyFor).
 */
export function mediaKeys(systemKey: string, id: string = randomUUID()) {
  const short = id.replace(/-/g, '').slice(0, 8).toLowerCase();
  return {
    image: `exercises/${systemKey}/image-${short}.webp`,
    thumb: `exercises/${systemKey}/thumb-${short}.webp`,
    video: `exercises/${systemKey}/video-${short}.mp4`,
  };
}

/** Thumbnail of an image uploaded by the script; null for other keys (then the image itself is used). */
export function thumbKeyFor(imageKey: string | null): string | null {
  const match = imageKey ? IMAGE_KEY.exec(imageKey) : null;
  return match ? `${match[1]}thumb-${match[2]}.webp` : null;
}

/** "bird_dog.jpg" → { systemKey: 'bird_dog', kind: 'image' }; null for anything else. */
export function parseMediaFileName(fileName: string): { systemKey: string; kind: ExerciseMediaKind } | null {
  const kind = mediaKindOf(fileName);
  if (!kind) return null;
  const systemKey = fileName.slice(0, -extname(fileName).length).toLowerCase();
  return isSystemKey(systemKey) ? { systemKey, kind } : null;
}
