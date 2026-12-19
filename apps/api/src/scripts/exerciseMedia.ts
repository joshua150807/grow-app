/**
 * Übungsbibliothek: uploads an image and/or video for a system exercise to R2 and links it.
 *
 *   npm --workspace @grow/api run exercise:media -- <system_key> [--image <file>] [--video <file>]
 *   npm --workspace @grow/api run exercise:media -- <system_key> --remove-image | --remove-video
 *   add --dry-run to only check the files
 *
 * Images: jpg/png/webp up to 5 MB (square, ~1080 px). Videos: mp4 (H.264, AAC or no sound) or mov up to
 * 60 MB, ideally 9:16 or 4:5 and 10-40 s. Files are uploaded as they are. The old file is deleted after
 * the new one is linked. Needs the API environment (DATABASE_URL, R2_*), e.g. from apps/api/.env.
 */
import 'dotenv/config';
import { readFile, stat } from 'node:fs/promises';
import { config } from '../config/index.js';
import { getPgPool } from '../db/client.js';
import { createExerciseLibraryRepository } from '../modules/exerciseLibrary/exerciseLibraryRepository.js';
import { checkMediaFile, isSystemKey, mediaKey, type ExerciseMediaKind } from '../modules/exerciseLibrary/exerciseMedia.js';
import { getConfiguredMediaStorage } from '../modules/media/r2Storage.js';

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

async function main() {
  const args = process.argv.slice(2);
  const systemKey = args[0];
  const dryRun = args.includes('--dry-run');
  const files: Partial<Record<ExerciseMediaKind, string>> = { image: option(args, '--image'), video: option(args, '--video') };
  const remove: Record<ExerciseMediaKind, boolean> = { image: args.includes('--remove-image'), video: args.includes('--remove-video') };
  if (!systemKey || !isSystemKey(systemKey) || (!files.image && !files.video && !remove.image && !remove.video)) {
    console.error('Usage: exercise:media -- <system_key> [--image <file>] [--video <file>] [--remove-image] [--remove-video] [--dry-run]');
    process.exitCode = 1;
    return;
  }

  const repository = createExerciseLibraryRepository(getPgPool());
  const current = await repository.findMedia(systemKey);
  if (!current) {
    console.error(`No system exercise with system_key "${systemKey}".`);
    process.exitCode = 1;
    return;
  }

  const uploads: Array<{ kind: ExerciseMediaKind; path: string; contentType: string; key: string }> = [];
  for (const kind of ['image', 'video'] as const) {
    const path = files[kind];
    if (!path) continue;
    const checked = checkMediaFile(kind, path, (await stat(path)).size);
    if ('error' in checked) {
      console.error(checked.error);
      process.exitCode = 1;
      return;
    }
    uploads.push({ kind, path, contentType: checked.contentType, key: mediaKey(systemKey, kind, checked.ext) });
  }

  if (dryRun) {
    for (const upload of uploads) console.log(`ok   ${upload.kind}: ${upload.path} -> ${upload.key}`);
    for (const kind of ['image', 'video'] as const) if (remove[kind]) console.log(`ok   remove ${kind}: ${current[`${kind}_key`] ?? '(none)'}`);
    return;
  }

  const storage = getConfiguredMediaStorage(config);
  if (!storage) {
    console.error('R2 is not configured (R2_* environment variables).');
    process.exitCode = 1;
    return;
  }

  const changes: { image_key?: string | null; video_key?: string | null } = {};
  for (const upload of uploads) {
    await storage.putObject(upload.key, new Uint8Array(await readFile(upload.path)), upload.contentType);
    changes[`${upload.kind}_key`] = upload.key;
    console.log(`uploaded ${upload.kind}: ${upload.key}`);
  }
  for (const kind of ['image', 'video'] as const) if (remove[kind] && !files[kind]) changes[`${kind}_key`] = null;

  await repository.setMedia(systemKey, changes);
  console.log(`linked to ${systemKey}`);

  for (const kind of ['image', 'video'] as const) {
    const old = current[`${kind}_key`];
    if (old && `${kind}_key` in changes && changes[`${kind}_key`] !== old) {
      await storage.deleteObject(old).catch((error: unknown) => console.warn(`could not delete old ${kind} ${old}:`, error));
    }
  }
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => getPgPool().end().catch(() => undefined));
