/**
 * S17c: imports music into the library (public.music_tracks + private R2 bucket).
 *
 *   npm --workspace @grow/api run music:import -- <folder> [--dry-run]
 *
 * <folder> holds the audio files and a tracks.csv (comma or semicolon) with the columns
 *   file,title,artist,genre,license,source_name,source_url,attribution
 * genre: chill, lofi, pop, hiphop, electronic, rock, acoustic, cinematic, ambient, classical, energy
 * license: cc0, cc_by (attribution required) or licensed
 *
 * Needs ffmpeg/ffprobe on the PATH and the API environment (DATABASE_URL, R2_*), e.g. from apps/api/.env.
 * Every file is converted to AAC (m4a, 128 kbit/s, loudness -14 LUFS, no metadata). Tracks that
 * already exist (same title and artist) are skipped, so the command can simply be run again.
 * --dry-run checks the list and the files without uploading or writing anything.
 */
import 'dotenv/config';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { config } from '../config/index.js';
import { getPgPool } from '../db/client.js';
import { getConfiguredMediaStorage } from '../modules/media/r2Storage.js';
import { durationProblem, musicImportRowSchema, parseCsv, waveformFromSamples, type MusicImportRow } from '../modules/music/musicImport.js';
import { createMusicRepository } from '../modules/music/musicRepository.js';

const run = promisify(execFile);
const MAX_BUFFER = 256 * 1024 * 1024;

async function probeDurationMs(path: string): Promise<number> {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', path]);
  return Math.round(Number(stdout.trim()) * 1000);
}

async function convert(input: string, output: string): Promise<void> {
  await run('ffmpeg', [
    '-v', 'error', '-y', '-i', input,
    '-vn', '-map_metadata', '-1',
    '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11',
    '-ac', '2', '-ar', '44100', '-c:a', 'aac', '-b:a', '128k',
    '-movflags', '+faststart',
    output,
  ], { maxBuffer: MAX_BUFFER });
}

async function waveform(path: string): Promise<number[]> {
  const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', path, '-ac', '1', '-ar', '4000', '-f', 's16le', '-'], {
    encoding: 'buffer',
    maxBuffer: MAX_BUFFER,
  });
  const bytes = stdout as unknown as Buffer;
  return waveformFromSamples(new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2)));
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const folder = args.find((arg) => !arg.startsWith('--'));
  if (!folder) {
    console.error('Usage: music:import -- <folder with tracks.csv> [--dry-run]');
    process.exit(1);
  }

  const rows = parseCsv(await readFile(join(folder, 'tracks.csv'), 'utf8'));
  const valid: MusicImportRow[] = [];
  rows.forEach((raw, index) => {
    const parsed = musicImportRowSchema.safeParse(raw);
    if (parsed.success) valid.push(parsed.data);
    else console.error(`Line ${index + 2}: ${parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')}`);
  });
  if (valid.length !== rows.length) {
    console.error('Fix the lines above first. Nothing was imported.');
    process.exit(1);
  }

  const storage = dryRun ? null : getConfiguredMediaStorage(config);
  if (!dryRun && !storage) {
    console.error('R2 is not configured (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_SOCIAL_BUCKET).');
    process.exit(1);
  }
  const pool = dryRun ? null : getPgPool();
  const repository = pool ? createMusicRepository(pool) : null;
  const work = await mkdtemp(join(tmpdir(), 'grow-music-'));
  let imported = 0;
  let skipped = 0;
  let failed = 0;

  try {
    for (const row of valid) {
      const label = `${row.artist} - ${row.title}`;
      try {
        if (pool) {
          const existing = await pool.query('select 1 from public.music_tracks where lower(title) = lower($1) and lower(artist) = lower($2)', [row.title, row.artist]);
          if (existing.rowCount) {
            skipped += 1;
            console.log(`skip    ${label} (already in the library)`);
            continue;
          }
        }
        const output = join(work, `${randomUUID()}.m4a`);
        await convert(join(folder, row.file), output);
        const durationMs = await probeDurationMs(output);
        const problem = durationProblem(durationMs);
        if (problem) throw new Error(`track is ${problem}`);
        const bars = await waveform(output);
        if (dryRun || !storage || !repository) {
          imported += 1;
          console.log(`ok      ${label} (${Math.round(durationMs / 1000)} s) [dry run]`);
          continue;
        }
        const audioKey = `music/${randomUUID()}.m4a`;
        await storage.putObject(audioKey, new Uint8Array(await readFile(output)), 'audio/mp4');
        try {
          await repository.insert({
            title: row.title,
            artist: row.artist,
            genre: row.genre,
            durationMs,
            audioKey,
            waveform: bars,
            license: row.license,
            sourceName: row.source_name,
            sourceUrl: row.source_url ?? null,
            attribution: row.attribution ?? null,
          });
        } catch (error) {
          await storage.deleteObject(audioKey).catch(() => undefined);
          throw error;
        }
        imported += 1;
        console.log(`import  ${label} (${Math.round(durationMs / 1000)} s)`);
      } catch (error) {
        failed += 1;
        console.error(`error   ${label}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  } finally {
    await rm(work, { recursive: true, force: true });
    await pool?.end();
  }

  console.log(`\n${imported} imported, ${skipped} skipped, ${failed} failed${dryRun ? ' (dry run, nothing written)' : ''}.`);
  if (failed > 0) process.exit(1);
}

void main();
