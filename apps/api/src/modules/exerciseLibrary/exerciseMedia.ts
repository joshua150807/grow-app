import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';

/** Upload rules for exercise images and videos (used by the exercise:media script). */
export const EXERCISE_MEDIA = {
  image: { maxBytes: 5 * 1024 * 1024, types: { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' } },
  video: { maxBytes: 60 * 1024 * 1024, types: { '.mp4': 'video/mp4', '.mov': 'video/quicktime' } },
} as const;
export type ExerciseMediaKind = keyof typeof EXERCISE_MEDIA;

const SYSTEM_KEY = /^[a-z0-9_]{2,80}$/;

export function isSystemKey(value: string): boolean {
  return SYSTEM_KEY.test(value);
}

/** Content type for a file, or an error message. */
export function checkMediaFile(kind: ExerciseMediaKind, fileName: string, size: number): { contentType: string; ext: string } | { error: string } {
  const ext = extname(fileName).toLowerCase();
  const types = EXERCISE_MEDIA[kind].types as Record<string, string>;
  const contentType = types[ext];
  if (!contentType) return { error: `${kind}: unsupported file type ${ext || '(none)'}; allowed: ${Object.keys(types).join(', ')}` };
  if (size <= 0) return { error: `${kind}: file is empty` };
  if (size > EXERCISE_MEDIA[kind].maxBytes) {
    return { error: `${kind}: file is larger than ${Math.round(EXERCISE_MEDIA[kind].maxBytes / 1024 / 1024)} MB` };
  }
  return { contentType, ext: ext === '.jpeg' ? '.jpg' : ext };
}

/** A new key per upload, so cached signed URLs of the old file never show the new one (and vice versa). */
export function mediaKey(systemKey: string, kind: ExerciseMediaKind, ext: string, id: string = randomUUID()): string {
  return `exercises/${systemKey}/${kind}-${id.slice(0, 8)}${ext}`;
}
