/**
 * Übungsbibliothek: images and videos of system exercises (R2 + training_exercises_v2).
 *
 *   One exercise:
 *     npm --workspace @grow/api run exercise:media -- <system_key> [--image <file>] [--video <file>]
 *     npm --workspace @grow/api run exercise:media -- <system_key> --remove-image | --remove-video
 *   Whole folder (files named after the exercise: bird_dog.jpg, bird_dog.mp4, ...):
 *     npm --workspace @grow/api run exercise:media -- --dir <folder> [--only-missing]
 *   Checklist with status (CSV for Excel/Numbers):
 *     npm --workspace @grow/api run exercise:media -- --list > uebungen-medien.csv
 *   --dry-run checks everything without uploading.
 *
 * Images (jpg/png/webp up to 30 MB) become a square 1080 px WebP plus a 480 px thumbnail; videos
 * (mp4/mov up to 500 MB) become H.264 720p, max 40 s, no sound. Needs ffmpeg on the PATH for videos
 * and the API environment (DATABASE_URL, R2_*), e.g. from apps/api/.env.
 */
import 'dotenv/config';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { config } from '../config/index.js';
import { getPgPool } from '../db/client.js';
import { createExerciseLibraryRepository } from '../modules/exerciseLibrary/exerciseLibraryRepository.js';
import { checkMediaFile, isSystemKey, thumbKeyFor, type ExerciseMediaKind } from '../modules/exerciseLibrary/exerciseMedia.js';
import { mediaListCsv } from '../modules/exerciseLibrary/exerciseMediaList.js';
import { planFolder, uploadExerciseMedia, type CurrentMedia, type MediaJob } from '../modules/exerciseLibrary/exerciseMediaUpload.js';
import { getConfiguredMediaStorage } from '../modules/media/r2Storage.js';

const USAGE = `Usage:
  exercise:media -- <system_key> [--image <file>] [--video <file>] [--remove-image] [--remove-video] [--dry-run]
  exercise:media -- --dir <folder> [--only-missing] [--dry-run]
  exercise:media -- --list`;

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

/** Problems with a job's files (type, size, decodable image), without uploading anything. */
async function checkJob(job: MediaJob): Promise<string[]> {
  const problems: string[] = [];
  for (const [kind, path] of [['image', job.imagePath], ['video', job.videoPath]] as Array<[ExerciseMediaKind, string | undefined]>) {
    if (!path) continue;
    try {
      const problem = checkMediaFile(kind, path, (await stat(path)).size);
      if (problem) problems.push(problem);
      else if (kind === 'image') {
        const meta = await sharp(path).metadata();
        if ((meta.width ?? 0) < 600 || (meta.height ?? 0) < 600) problems.push(`image: only ${meta.width}x${meta.height} px, at least 600x600 (better 1080x1080)`);
      }
    } catch (error) {
      problems.push(`${kind}: ${path} cannot be read (${(error as Error).message})`);
    }
  }
  return problems;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const repository = createExerciseLibraryRepository(getPgPool());

  if (args.includes('--list')) {
    // BOM: Excel otherwise reads the umlauts as Latin-1.
    process.stdout.write(`\uFEFF${mediaListCsv(await repository.listMedia())}`);
    return;
  }

  const media = new Map<string, CurrentMedia>(
    (await repository.listMedia()).map((row) => [row.system_key, { image_key: row.image_key, video_key: row.video_key }]),
  );
  const dir = option(args, '--dir');
  let jobs: MediaJob[];
  const removals: Array<{ systemKey: string; kind: ExerciseMediaKind }> = [];

  if (dir) {
    const plan = planFolder(await readdir(dir), media, { onlyMissing: args.includes('--only-missing') });
    for (const item of plan.skipped) console.log(`skip ${item.file}: ${item.reason}`);
    jobs = plan.jobs.map((job) => ({
      systemKey: job.systemKey,
      imagePath: job.imagePath ? join(dir, job.imagePath) : undefined,
      videoPath: job.videoPath ? join(dir, job.videoPath) : undefined,
    }));
  } else {
    const systemKey = args[0];
    const job: MediaJob = { systemKey: systemKey ?? '', imagePath: option(args, '--image'), videoPath: option(args, '--video') };
    for (const kind of ['image', 'video'] as const) if (args.includes(`--remove-${kind}`)) removals.push({ systemKey: job.systemKey, kind });
    if (!systemKey || !isSystemKey(systemKey) || (!job.imagePath && !job.videoPath && removals.length === 0)) {
      console.error(USAGE);
      process.exitCode = 1;
      return;
    }
    if (!media.has(systemKey)) {
      console.error(`No active system exercise with system_key "${systemKey}". See --list.`);
      process.exitCode = 1;
      return;
    }
    jobs = job.imagePath || job.videoPath ? [job] : [];
  }

  let failed = 0;
  const valid: MediaJob[] = [];
  for (const job of jobs) {
    const problems = await checkJob(job);
    if (problems.length) {
      failed += 1;
      console.log(`FAIL ${job.systemKey}: ${problems.join('; ')}`);
    } else {
      valid.push(job);
    }
  }

  if (dryRun) {
    for (const job of valid) console.log(`ok   ${job.systemKey}${job.imagePath ? ' +image' : ''}${job.videoPath ? ' +video' : ''}`);
    for (const removal of removals) console.log(`ok   ${removal.systemKey}: remove ${removal.kind}`);
    console.log(`\n${valid.length} ok, ${failed} failed (dry run, nothing uploaded).`);
    if (failed) process.exitCode = 1;
    return;
  }

  const storage = getConfiguredMediaStorage(config);
  if (!storage) {
    console.error('R2 is not configured (R2_* environment variables).');
    process.exitCode = 1;
    return;
  }
  const deps = { storage, setMedia: repository.setMedia, log: (message: string) => console.log(message) };

  let done = 0;
  for (const job of valid) {
    console.log(`${job.systemKey}`);
    try {
      await uploadExerciseMedia(deps, job, media.get(job.systemKey)!);
      done += 1;
    } catch (error) {
      failed += 1;
      console.log(`  FAIL: ${(error as Error).message}`);
    }
  }
  for (const removal of removals) {
    const current = media.get(removal.systemKey)!;
    const key = current[`${removal.kind}_key`];
    await repository.setMedia(removal.systemKey, { [`${removal.kind}_key`]: null });
    if (key) await storage.deleteObject(key).catch(() => undefined);
    const thumb = removal.kind === 'image' ? thumbKeyFor(key) : null;
    if (thumb) await storage.deleteObject(thumb).catch(() => undefined);
    console.log(`${removal.systemKey}: ${removal.kind} removed`);
  }
  console.log(`\n${done} uploaded, ${failed} failed.`);
  if (failed) process.exitCode = 1;
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => getPgPool().end().catch(() => undefined));
