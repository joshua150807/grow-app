import { readFile } from 'node:fs/promises';
import type { MediaStorage } from '../media/r2Storage.js';
import { MEDIA_CACHE_CONTROL, mediaKeys, parseMediaFileName, thumbKeyFor } from './exerciseMedia.js';
import { processExerciseImage, processExerciseVideo, type ProcessedExerciseImage } from './exerciseMediaProcessing.js';

export type CurrentMedia = { image_key: string | null; video_key: string | null };
export type MediaJob = { systemKey: string; imagePath?: string; videoPath?: string };

export type MediaUploadDeps = {
  storage: Pick<MediaStorage, 'putObject' | 'deleteObject'>;
  setMedia(systemKey: string, media: { image_key?: string | null; video_key?: string | null }): Promise<boolean>;
  processImage?: (input: Uint8Array) => Promise<ProcessedExerciseImage>;
  processVideo?: (path: string) => Promise<{ video: Uint8Array; poster: Uint8Array }>;
  readBytes?: (path: string) => Promise<Uint8Array>;
  log?: (message: string) => void;
};

/**
 * Shrinks, uploads and links the media of one exercise; old files are deleted only after the new
 * ones are linked. Without an image, the video's still frame becomes the image (when the exercise
 * has none yet), so cards never stay empty once a video exists.
 */
export async function uploadExerciseMedia(deps: MediaUploadDeps, job: MediaJob, current: CurrentMedia): Promise<{ image_key?: string; video_key?: string }> {
  const processImage = deps.processImage ?? processExerciseImage;
  const processVideo = deps.processVideo ?? processExerciseVideo;
  const readBytes = deps.readBytes ?? (async (path: string) => new Uint8Array(await readFile(path)));
  const log = deps.log ?? (() => undefined);
  const keys = mediaKeys(job.systemKey);
  const put = (key: string, body: Uint8Array, type: string) => deps.storage.putObject(key, body, type, { cacheControl: MEDIA_CACHE_CONTROL });
  const linked: { image_key?: string; video_key?: string } = {};

  let imageSource = job.imagePath ? await readBytes(job.imagePath) : null;
  if (job.videoPath) {
    const { video, poster } = await processVideo(job.videoPath);
    await put(keys.video, video, 'video/mp4');
    linked.video_key = keys.video;
    log(`  video ${Math.round(video.byteLength / 1024)} KB`);
    if (!imageSource && !current.image_key) imageSource = poster;
  }
  if (imageSource) {
    const { image, thumb } = await processImage(imageSource);
    await put(keys.thumb, thumb, 'image/webp');
    await put(keys.image, image, 'image/webp');
    linked.image_key = keys.image;
    log(`  image ${Math.round(image.byteLength / 1024)} KB, thumb ${Math.round(thumb.byteLength / 1024)} KB`);
  }
  if (!linked.image_key && !linked.video_key) return linked;

  await deps.setMedia(job.systemKey, linked);

  const old = [
    linked.image_key ? current.image_key : null,
    linked.image_key ? thumbKeyFor(current.image_key) : null,
    linked.video_key ? current.video_key : null,
  ].filter((key): key is string => Boolean(key));
  for (const key of old) {
    await deps.storage.deleteObject(key).catch((error: unknown) => log(`  could not delete old file ${key}: ${String(error)}`));
  }
  return linked;
}

export type FolderPlan = {
  jobs: MediaJob[];
  skipped: Array<{ file: string; reason: string }>;
};

/**
 * Files named after the exercise ("bird_dog.jpg", "bird_dog.mp4") → one job per exercise.
 * Unknown names, duplicates and, with onlyMissing, exercises that already have that file are skipped.
 */
export function planFolder(
  fileNames: string[],
  media: Map<string, CurrentMedia>,
  options: { onlyMissing?: boolean } = {},
): FolderPlan {
  const jobs = new Map<string, MediaJob>();
  const skipped: FolderPlan['skipped'] = [];
  for (const file of [...fileNames].sort()) {
    if (file.startsWith('.')) continue;
    const parsed = parseMediaFileName(file);
    if (!parsed) {
      skipped.push({ file, reason: 'Dateiname ist kein system_key mit .jpg/.jpeg/.png/.webp/.mp4/.mov/.m4v' });
      continue;
    }
    const current = media.get(parsed.systemKey);
    if (!current) {
      skipped.push({ file, reason: `keine aktive System-Übung "${parsed.systemKey}"` });
      continue;
    }
    if (options.onlyMissing && current[`${parsed.kind}_key`]) {
      skipped.push({ file, reason: `${parsed.kind === 'image' ? 'Bild' : 'Video'} ist schon vorhanden (--only-missing)` });
      continue;
    }
    const job = jobs.get(parsed.systemKey) ?? { systemKey: parsed.systemKey };
    const field = parsed.kind === 'image' ? 'imagePath' : 'videoPath';
    if (job[field]) {
      skipped.push({ file, reason: `zweite ${parsed.kind === 'image' ? 'Bild' : 'Video'}-Datei für "${parsed.systemKey}"` });
      continue;
    }
    job[field] = file;
    jobs.set(parsed.systemKey, job);
  }
  return { jobs: [...jobs.values()], skipped };
}
