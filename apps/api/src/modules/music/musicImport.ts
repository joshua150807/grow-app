import { z } from 'zod';
import { MAX_MUSIC_TRACK_MS, MIN_MUSIC_CLIP_MS, MUSIC_GENRES, MUSIC_LICENSES } from './musicSchemas.js';

/** Number of loudness bars stored per track (the clip picker draws them). */
export const WAVEFORM_BARS = 64;

/**
 * One line of the import list (tracks.csv). The licence and source are stored with the track as
 * proof where it came from; cc_by needs the credit line.
 */
export const musicImportRowSchema = z.object({
  file: z.string().trim().min(1).max(200).regex(/^[^/\\]+\.(mp3|m4a|wav|ogg|flac|aac)$/i, 'file must be a file name in the folder (mp3, m4a, wav, ogg, flac, aac)'),
  title: z.string().trim().min(1).max(120),
  artist: z.string().trim().min(1).max(120),
  genre: z.enum(MUSIC_GENRES),
  license: z.enum(MUSIC_LICENSES),
  source_name: z.string().trim().min(1).max(120),
  source_url: z.string().trim().max(500).url().optional().or(z.literal('').transform(() => undefined)),
  attribution: z.string().trim().max(300).optional().or(z.literal('').transform(() => undefined)),
}).strict().refine((row) => row.license !== 'cc_by' || Boolean(row.attribution), {
  message: 'cc_by needs an attribution (credit line)',
  path: ['attribution'],
});
export type MusicImportRow = z.infer<typeof musicImportRowSchema>;

/** Minimal CSV reader: comma or semicolon (Excel in German), quotes, "" inside quotes, CRLF. */
export function parseCsv(text: string): Array<Record<string, string>> {
  const source = text.replace(/^\uFEFF/, '');
  const firstLine = source.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]!;
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows.filter((cells) => cells.some((cell) => cell.trim() !== ''));
  if (!header) return [];
  const keys = header.map((key) => key.trim().toLowerCase());
  return body.map((cells) => Object.fromEntries(keys.map((key, column) => [key, (cells[column] ?? '').trim()])));
}

/**
 * Loudness bars (0..100) from mono 16-bit samples: the peak of every bar, scaled so the loudest
 * bar is 100. Quiet tracks keep their shape; silence stays 0.
 */
export function waveformFromSamples(samples: Int16Array, bars = WAVEFORM_BARS): number[] {
  const peaks = new Array<number>(bars).fill(0);
  if (samples.length === 0) return peaks;
  const size = samples.length / bars;
  for (let bar = 0; bar < bars; bar += 1) {
    const start = Math.floor(bar * size);
    const end = Math.max(start + 1, Math.floor((bar + 1) * size));
    let peak = 0;
    for (let index = start; index < end && index < samples.length; index += 1) {
      const value = Math.abs(samples[index]!);
      if (value > peak) peak = value;
    }
    peaks[bar] = peak;
  }
  const loudest = Math.max(...peaks);
  return loudest === 0 ? peaks : peaks.map((peak) => Math.round((peak / loudest) * 100));
}

/** A track must be long enough for the shortest clip and short enough for the library. */
export function durationProblem(durationMs: number): string | null {
  if (!Number.isFinite(durationMs) || durationMs < MIN_MUSIC_CLIP_MS) return `shorter than ${MIN_MUSIC_CLIP_MS / 1000} s`;
  if (durationMs > MAX_MUSIC_TRACK_MS) return `longer than ${MAX_MUSIC_TRACK_MS / 60_000} min`;
  return null;
}
