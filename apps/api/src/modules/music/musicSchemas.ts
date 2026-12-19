import { z } from 'zod';
import { uuidSchema } from '../community/communitySchemas.js';

/** S17c: a story or post plays a 5-15 s clip of one track. */
export const MIN_MUSIC_CLIP_MS = 5_000;
export const MAX_MUSIC_CLIP_MS = 15_000;
/** Longest track we accept (import) and the furthest a clip can start. */
export const MAX_MUSIC_TRACK_MS = 900_000;
export const MUSIC_PAGE_SIZE = 30;
export const MUSIC_MAX_OFFSET = 600;
export const MUSIC_URL_TTL_SECONDS = 60 * 60;
export const MUSIC_URL_STABLE_SECONDS = 30 * 60;

export const MUSIC_GENRES = ['chill', 'lofi', 'pop', 'hiphop', 'electronic', 'rock', 'acoustic', 'cinematic', 'ambient', 'classical', 'energy'] as const;
export type MusicGenre = (typeof MUSIC_GENRES)[number];
export const MUSIC_LICENSES = ['cc0', 'cc_by', 'licensed'] as const;
export type MusicLicense = (typeof MUSIC_LICENSES)[number];

/** The chosen clip; the server checks that the track is active and the clip fits into it. */
export const musicClipSchema = z.object({
  track_id: uuidSchema,
  start_ms: z.number().int().min(0).max(MAX_MUSIC_TRACK_MS),
  duration_ms: z.number().int().min(MIN_MUSIC_CLIP_MS).max(MAX_MUSIC_CLIP_MS),
}).strict();
export type MusicClip = z.infer<typeof musicClipSchema>;

export const musicListQuerySchema = z.object({
  q: z.string().trim().max(60).optional(),
  genre: z.enum(MUSIC_GENRES).optional(),
  sort: z.enum(['popular', 'new']).default('popular'),
  offset: z.coerce.number().int().min(0).max(MUSIC_MAX_OFFSET).default(0),
}).strict();

export const adminMusicListQuerySchema = z.object({
  status: z.enum(['all', 'active', 'inactive']).default('all'),
  offset: z.coerce.number().int().min(0).max(5_000).default(0),
}).strict();

export const musicTrackParamsSchema = z.object({ id: uuidSchema }).strict();
export const adminMusicUpdateSchema = z.object({ is_active: z.boolean() }).strict();

export type MusicTrack = {
  id: string;
  title: string;
  artist: string;
  genre: MusicGenre;
  duration_ms: number;
  /** Loudness bars 0..100 for the clip picker. */
  waveform: number[];
  /** Signed, short-lived link to the audio file (null without storage). */
  url: string | null;
  /** Credit line for licences that need one, otherwise null. */
  attribution: string | null;
};

export type MusicTrackPage = { tracks: MusicTrack[]; next_offset: number | null };

export type AdminMusicTrack = MusicTrack & {
  license: MusicLicense;
  source_name: string;
  source_url: string | null;
  is_active: boolean;
  use_count: number;
  created_at: string;
};

/** What a viewer gets for the music of a story or post. */
export type MusicPlayback = {
  track_id: string;
  title: string;
  artist: string;
  attribution: string | null;
  url: string;
  start_ms: number;
  duration_ms: number;
};

/** Start + length must lie inside the track. */
export function clipFits(clip: Pick<MusicClip, 'start_ms' | 'duration_ms'>, trackDurationMs: number): boolean {
  return clip.start_ms >= 0 && clip.start_ms + clip.duration_ms <= trackDurationMs;
}
