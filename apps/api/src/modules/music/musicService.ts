import { requireAdminOrCeoFromProfile } from '../../auth/permissions.js';
import { createProfileRoleLookup, type ProfileRoleLookup } from '../../auth/profileRoleRepository.js';
import type { AuthUser } from '../../auth/types.js';
import { config } from '../../config/index.js';
import { AppError } from '../../errors/appError.js';
import { getConfiguredMediaStorage, type MediaStorage } from '../media/r2Storage.js';
import { createMusicRepository, type MusicRepository, type MusicTrackRow } from './musicRepository.js';
import {
  adminMusicListQuerySchema,
  adminMusicUpdateSchema,
  clipFits,
  musicListQuerySchema,
  musicTrackParamsSchema,
  MUSIC_PAGE_SIZE,
  MUSIC_URL_STABLE_SECONDS,
  MUSIC_URL_TTL_SECONDS,
  type AdminMusicTrack,
  type MusicClip,
  type MusicGenre,
  type MusicPlayback,
  type MusicTrack,
  type MusicTrackPage,
} from './musicSchemas.js';

/** Track rows change rarely (import, switch on/off); a short cache keeps story lists to one query. */
const TRACK_CACHE_MS = 60_000;
const TRACK_CACHE_MAX = 500;

export type MusicServiceDeps = {
  repository?: MusicRepository;
  storage?: MediaStorage | null;
  lookupRole?: ProfileRoleLookup;
  now?: () => number;
  warn?: (context: Record<string, unknown>, message: string) => void;
};

export type MusicService = {
  list(user: AuthUser, query: unknown): Promise<MusicTrackPage>;
  genres(user: AuthUser): Promise<{ genres: Array<{ genre: MusicGenre; count: number }> }>;
  /** Throws 422 when the track is gone or switched off, or when the clip does not fit into it. */
  checkClip(clip: MusicClip): Promise<void>;
  /** Best effort; never throws. */
  recordUse(trackId: string): Promise<void>;
  /** Playback info for clips; clips of missing or switched-off tracks are left out. */
  resolveClips(clips: MusicClip[]): Promise<Map<string, Omit<MusicPlayback, 'start_ms' | 'duration_ms'>>>;
  adminList(user: AuthUser, query: unknown): Promise<{ tracks: AdminMusicTrack[]; counts: { active: number; inactive: number }; next_offset: number | null }>;
  adminUpdate(user: AuthUser, params: unknown, body: unknown): Promise<{ track: AdminMusicTrack }>;
};

export function createMusicService(deps: MusicServiceDeps = {}): MusicService {
  const repository = deps.repository ?? createMusicRepository();
  const storage = deps.storage === undefined ? getConfiguredMediaStorage(config) : deps.storage;
  const lookupRole = deps.lookupRole ?? createProfileRoleLookup();
  const now = deps.now ?? Date.now;
  const warn = deps.warn ?? (() => undefined);
  const cache = new Map<string, { row: MusicTrackRow | null; expiresAt: number }>();

  const sign = (key: string) => (storage
    ? storage.createReadUrl(key, MUSIC_URL_TTL_SECONDS, { stableSeconds: MUSIC_URL_STABLE_SECONDS })
    : Promise.resolve(null));

  async function toTrack(row: MusicTrackRow): Promise<MusicTrack> {
    return {
      id: row.id,
      title: row.title,
      artist: row.artist,
      genre: row.genre,
      duration_ms: row.duration_ms,
      waveform: (row.waveform ?? []).map((value) => Math.max(0, Math.min(100, Number(value) || 0))),
      url: await sign(row.audio_key),
      attribution: row.attribution,
    };
  }

  async function toAdminTrack(row: MusicTrackRow): Promise<AdminMusicTrack> {
    return {
      ...(await toTrack(row)),
      license: row.license,
      source_name: row.source_name,
      source_url: row.source_url,
      is_active: row.is_active,
      use_count: row.use_count,
      created_at: row.created_at,
    };
  }

  /** Active rows by id, from the cache where possible. */
  async function activeRows(ids: string[]): Promise<Map<string, MusicTrackRow>> {
    const unique = [...new Set(ids)];
    const time = now();
    const result = new Map<string, MusicTrackRow>();
    const missing: string[] = [];
    for (const id of unique) {
      const hit = cache.get(id);
      if (hit && hit.expiresAt > time) {
        if (hit.row) result.set(id, hit.row);
      } else {
        missing.push(id);
      }
    }
    if (missing.length > 0) {
      const rows = await repository.findActive(missing);
      if (cache.size > TRACK_CACHE_MAX) cache.clear();
      const found = new Map(rows.map((row) => [row.id, row]));
      for (const id of missing) {
        const row = found.get(id) ?? null;
        cache.set(id, { row, expiresAt: time + TRACK_CACHE_MS });
        if (row) result.set(id, row);
      }
    }
    return result;
  }

  async function requireAdmin(user: AuthUser) {
    await requireAdminOrCeoFromProfile(user, lookupRole);
  }

  return {
    async list(_user, query) {
      const input = musicListQuerySchema.parse(query ?? {});
      const rows = await repository.listActive({
        q: input.q || undefined,
        genre: input.genre,
        sort: input.sort,
        offset: input.offset,
        limit: MUSIC_PAGE_SIZE + 1,
      });
      const page = rows.slice(0, MUSIC_PAGE_SIZE);
      return {
        tracks: await Promise.all(page.map(toTrack)),
        next_offset: rows.length > MUSIC_PAGE_SIZE ? input.offset + MUSIC_PAGE_SIZE : null,
      };
    },

    async genres() {
      return { genres: await repository.genreCounts() };
    },

    async checkClip(clip) {
      // Never from the cache: a track switched off a moment ago must not be picked any more.
      const [row] = await repository.findActive([clip.track_id]);
      if (!row) throw new AppError(422, 'MUSIC_TRACK_NOT_FOUND', 'This song is no longer available.');
      if (!clipFits(clip, row.duration_ms)) {
        throw new AppError(422, 'MUSIC_CLIP_INVALID', 'The selected part does not fit into the song.');
      }
    },

    async recordUse(trackId) {
      try {
        await repository.recordUse(trackId);
      } catch (error) {
        warn({ err: error instanceof Error ? error.message : String(error) }, 'Music use could not be counted');
      }
    },

    async resolveClips(clips) {
      const resolved = new Map<string, Omit<MusicPlayback, 'start_ms' | 'duration_ms'>>();
      if (clips.length === 0) return resolved;
      const rows = await activeRows(clips.map((clip) => clip.track_id));
      await Promise.all([...rows.values()].map(async (row) => {
        const url = await sign(row.audio_key);
        if (!url) return;
        resolved.set(row.id, { track_id: row.id, title: row.title, artist: row.artist, attribution: row.attribution, url });
      }));
      return resolved;
    },

    async adminList(user, query) {
      const input = adminMusicListQuerySchema.parse(query ?? {});
      await requireAdmin(user);
      const [rows, counts] = await Promise.all([
        repository.listAll(input.status, input.offset, MUSIC_PAGE_SIZE + 1),
        repository.countAll(),
      ]);
      const page = rows.slice(0, MUSIC_PAGE_SIZE);
      return {
        tracks: await Promise.all(page.map(toAdminTrack)),
        counts,
        next_offset: rows.length > MUSIC_PAGE_SIZE ? input.offset + MUSIC_PAGE_SIZE : null,
      };
    },

    async adminUpdate(user, params, body) {
      const { id } = musicTrackParamsSchema.parse(params);
      const input = adminMusicUpdateSchema.parse(body ?? {});
      await requireAdmin(user);
      const row = await repository.setActive(id, input.is_active);
      if (!row) throw new AppError(404, 'MUSIC_TRACK_NOT_FOUND', 'Track not found.');
      cache.delete(id);
      return { track: await toAdminTrack(row) };
    },
  };
}
