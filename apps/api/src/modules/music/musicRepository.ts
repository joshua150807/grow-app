import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import type { MusicGenre, MusicLicense } from './musicSchemas.js';

type Queryable = Pick<pg.Pool, 'query'>;

export type MusicTrackRow = {
  id: string;
  title: string;
  artist: string;
  genre: MusicGenre;
  duration_ms: number;
  audio_key: string;
  waveform: number[];
  attribution: string | null;
  license: MusicLicense;
  source_name: string;
  source_url: string | null;
  is_active: boolean;
  use_count: number;
  created_at: string;
};

export type MusicListFilter = { q?: string; genre?: MusicGenre; sort: 'popular' | 'new'; offset: number; limit: number };

export type NewMusicTrack = {
  title: string;
  artist: string;
  genre: MusicGenre;
  durationMs: number;
  audioKey: string;
  waveform: number[];
  license: MusicLicense;
  sourceName: string;
  sourceUrl: string | null;
  attribution: string | null;
};

/** S17c: the music library (public.music_tracks, backend-only). */
export type MusicRepository = {
  listActive(filter: MusicListFilter): Promise<MusicTrackRow[]>;
  genreCounts(): Promise<Array<{ genre: MusicGenre; count: number }>>;
  /** Only active tracks; unknown or switched-off ids are missing from the result. */
  findActive(ids: string[]): Promise<MusicTrackRow[]>;
  /** Best effort: counts a use for "Beliebt". */
  recordUse(trackId: string): Promise<void>;
  listAll(status: 'all' | 'active' | 'inactive', offset: number, limit: number): Promise<MusicTrackRow[]>;
  countAll(): Promise<{ active: number; inactive: number }>;
  setActive(id: string, isActive: boolean): Promise<MusicTrackRow | null>;
  insert(track: NewMusicTrack): Promise<MusicTrackRow>;
};

const TRACK_COLUMNS = `
  id, title, artist, genre, duration_ms, audio_key, waveform::int[] as waveform, attribution, license,
  source_name, source_url, is_active, use_count, created_at::text as created_at`;

/** Escapes LIKE wildcards in user input. */
export function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

export function createMusicRepository(db: Queryable | null = null): MusicRepository {
  const pool = () => db ?? getPgPool();

  return {
    async listActive(filter) {
      const params: unknown[] = [];
      const where = ['is_active'];
      if (filter.q) {
        params.push(likePattern(filter.q));
        where.push(`(title ilike $${params.length} or artist ilike $${params.length})`);
      }
      if (filter.genre) {
        params.push(filter.genre);
        where.push(`genre = $${params.length}`);
      }
      params.push(filter.limit, filter.offset);
      const order = filter.sort === 'new' ? 'created_at desc, id' : 'use_count desc, created_at desc, id';
      const result = await pool().query<MusicTrackRow>(
        `select ${TRACK_COLUMNS} from public.music_tracks
         where ${where.join(' and ')}
         order by ${order}
         limit $${params.length - 1} offset $${params.length}`,
        params,
      );
      return result.rows;
    },

    async genreCounts() {
      const result = await pool().query<{ genre: MusicGenre; count: number }>(
        `select genre, count(*)::int as count from public.music_tracks where is_active group by genre order by count desc, genre`,
      );
      return result.rows;
    },

    async findActive(ids) {
      if (ids.length === 0) return [];
      const result = await pool().query<MusicTrackRow>(
        `select ${TRACK_COLUMNS} from public.music_tracks where id = any($1::uuid[]) and is_active`,
        [ids],
      );
      return result.rows;
    },

    async recordUse(trackId) {
      await pool().query(
        `update public.music_tracks set use_count = use_count + 1 where id = $1`,
        [trackId],
      );
    },

    async listAll(status, offset, limit) {
      const where = status === 'active' ? 'where is_active' : status === 'inactive' ? 'where not is_active' : '';
      const result = await pool().query<MusicTrackRow>(
        `select ${TRACK_COLUMNS} from public.music_tracks ${where}
         order by is_active desc, use_count desc, created_at desc, id
         limit $1 offset $2`,
        [limit, offset],
      );
      return result.rows;
    },

    async countAll() {
      const result = await pool().query<{ active: number; inactive: number }>(
        `select count(*) filter (where is_active)::int as active, count(*) filter (where not is_active)::int as inactive
         from public.music_tracks`,
      );
      return result.rows[0] ?? { active: 0, inactive: 0 };
    },

    async setActive(id, isActive) {
      const result = await pool().query<MusicTrackRow>(
        `update public.music_tracks set is_active = $2, updated_at = now() where id = $1 returning ${TRACK_COLUMNS}`,
        [id, isActive],
      );
      return result.rows[0] ?? null;
    },

    async insert(track) {
      const result = await pool().query<MusicTrackRow>(
        `insert into public.music_tracks
           (title, artist, genre, duration_ms, audio_key, waveform, license, source_name, source_url, attribution)
         values ($1, $2, $3, $4, $5, $6::smallint[], $7, $8, $9, $10)
         returning ${TRACK_COLUMNS}`,
        [track.title, track.artist, track.genre, track.durationMs, track.audioKey, track.waveform,
          track.license, track.sourceName, track.sourceUrl, track.attribution],
      );
      return result.rows[0]!;
    },
  };
}
