import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';

/** Detail page: square, sharp on 3x phones. */
export const IMAGE_EDGE = 1080;
/** Cards (158 x 112 pt) and list rows (64 pt) at 3x. */
export const THUMB_EDGE = 480;
/** Video: at most 720 px wide, 40 s, no sound. */
export const VIDEO_MAX_WIDTH = 720;
export const VIDEO_MAX_SECONDS = 40;
const MAX_INPUT_PIXELS = 50_000_000;

const run = promisify(execFile);

export type ProcessedExerciseImage = { image: Uint8Array; thumb: Uint8Array };

/** Square WebP image and thumbnail, EXIF orientation applied, all metadata dropped. */
export async function processExerciseImage(input: Uint8Array): Promise<ProcessedExerciseImage> {
  const base = () => sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' }).rotate();
  const image = await base()
    .resize({ width: IMAGE_EDGE, height: IMAGE_EDGE, fit: 'cover', position: 'attention' })
    .webp({ quality: 80, effort: 5 })
    .toBuffer();
  const thumb = await base()
    .resize({ width: THUMB_EDGE, height: THUMB_EDGE, fit: 'cover', position: 'attention' })
    .webp({ quality: 72, effort: 5 })
    .toBuffer();
  return { image: new Uint8Array(image), thumb: new Uint8Array(thumb) };
}

/** ffmpeg arguments: H.264 720p, 30 fps, no sound, moov atom first (starts playing before it is fully loaded). */
export function videoArgs(input: string, output: string): string[] {
  return [
    '-v', 'error', '-y', '-i', input,
    '-t', String(VIDEO_MAX_SECONDS),
    '-an', '-map_metadata', '-1',
    '-vf', `scale='min(${VIDEO_MAX_WIDTH},iw)':-2,fps=30`,
    '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
    '-preset', 'slow', '-crf', '27', '-maxrate', '2500k', '-bufsize', '5000k',
    '-movflags', '+faststart',
    output,
  ];
}

/** Compressed video plus a still frame (1 s in) that can serve as its image. */
export async function processExerciseVideo(inputPath: string): Promise<{ video: Uint8Array; poster: Uint8Array }> {
  const dir = await mkdtemp(join(tmpdir(), 'grow-exercise-'));
  try {
    const output = join(dir, 'video.mp4');
    const poster = join(dir, 'poster.png');
    await run('ffmpeg', videoArgs(inputPath, output), { maxBuffer: 16 * 1024 * 1024 });
    await run('ffmpeg', ['-v', 'error', '-y', '-ss', '1', '-i', output, '-frames:v', '1', poster]).catch(async () => {
      // Clips shorter than a second: take the first frame.
      await run('ffmpeg', ['-v', 'error', '-y', '-i', output, '-frames:v', '1', poster]);
    });
    return { video: new Uint8Array(await readFile(output)), poster: new Uint8Array(await readFile(poster)) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

