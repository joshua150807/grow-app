import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { MediaStorage } from '../src/modules/media/r2Storage.js';
import { likePattern, type MusicRepository, type MusicTrackRow } from '../src/modules/music/musicRepository.js';
import { createMusicService, type MusicService } from '../src/modules/music/musicService.js';
import { clipFits } from '../src/modules/music/musicSchemas.js';
import { durationProblem, musicImportRowSchema, parseCsv, waveformFromSamples } from '../src/modules/music/musicImport.js';
import { createPostSchema } from '../src/modules/social/postSchemas.js';
import { musicOverlaysForViewer } from '../src/modules/social/storyService.js';
import { createStorySchema } from '../src/modules/social/storySchemas.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const admin = { id: '33333333-3333-4333-8333-333333333333', email: null, role: 'authenticated' };
const trackId = '77777777-7777-4777-8777-777777777777';
const uploadId = '55555555-5555-4555-8555-555555555555';
const verify: AuthTokenVerifier = async (token) => (token === 'me' ? me : token === 'admin' ? admin : null);
const headers = { authorization: 'Bearer me' };
const adminHeaders = { authorization: 'Bearer admin' };

function trackRow(overrides: Partial<MusicTrackRow> = {}): MusicTrackRow {
  return {
    id: trackId,
    title: 'Morning Run',
    artist: 'Grow Studio',
    genre: 'energy',
    duration_ms: 120_000,
    audio_key: 'music/morning-run.m4a',
    waveform: [10, 50, 120, -5],
    attribution: null,
    license: 'cc0',
    source_name: 'Test',
    source_url: null,
    is_active: true,
    use_count: 3,
    created_at: '2026-12-19 10:00:00+00',
    ...overrides,
  };
}

function repository(overrides: Partial<MusicRepository> = {}): MusicRepository {
  return {
    listActive: vi.fn(async () => [trackRow()]),
    genreCounts: vi.fn(async () => [{ genre: 'energy' as const, count: 1 }]),
    findActive: vi.fn(async (ids: string[]) => (ids.includes(trackId) ? [trackRow()] : [])),
    recordUse: vi.fn(async () => undefined),
    listAll: vi.fn(async () => [trackRow(), trackRow({ id: '88888888-8888-4888-8888-888888888888', is_active: false })]),
    countAll: vi.fn(async () => ({ active: 1, inactive: 1 })),
    setActive: vi.fn(async (id: string, isActive: boolean) => (id === trackId ? trackRow({ is_active: isActive }) : null)),
    insert: vi.fn(),
    ...overrides,
  };
}

function storage(): MediaStorage {
  return {
    createUploadUrl: vi.fn(), createReadUrl: vi.fn(async (key: string) => `https://r2/get/${key}`), headObject: vi.fn(), readPrefix: vi.fn(),
    readRange: vi.fn(), getObject: vi.fn(), putObject: vi.fn(), deleteObject: vi.fn(), deletePrefix: vi.fn(),
  };
}

function service(repo = repository(), now = () => 1_000): MusicService {
  return createMusicService({
    repository: repo,
    storage: storage(),
    lookupRole: async (userId) => (userId === admin.id ? 'ceo' : 'user'),
    now,
  });
}

function app({ repo = repository(), socialEnabled = true, musicEnabled = true } = {}) {
  return buildApp({
    authTokenVerifier: verify,
    socialEnabled,
    musicEnabled,
    rateLimit: { disabled: true },
    musicService: service(repo),
  });
}

describe('music clips', () => {
  it('fit only inside the track', () => {
    expect(clipFits({ start_ms: 0, duration_ms: 15_000 }, 15_000)).toBe(true);
    expect(clipFits({ start_ms: 1, duration_ms: 15_000 }, 15_000)).toBe(false);
  });

  it('allows one music layer of 5-15 s per story', () => {
    const music = { type: 'music', track_id: trackId, start_ms: 1000, duration_ms: 15_000, x: 0.5, y: 0.3 };
    const ok = createStorySchema.safeParse({ upload_id: uploadId, overlays: [music] });
    expect(ok.success).toBe(true);
    expect(ok.success && ok.data.overlays[0]).toMatchObject({ type: 'music', style: 'card', scale: 1 });
    expect(createStorySchema.safeParse({ upload_id: uploadId, overlays: [music, music] }).success).toBe(false);
    expect(createStorySchema.safeParse({ upload_id: uploadId, overlays: [{ ...music, duration_ms: 4_999 }] }).success).toBe(false);
    expect(createStorySchema.safeParse({ upload_id: uploadId, overlays: [{ ...music, duration_ms: 15_001 }] }).success).toBe(false);
    expect(createStorySchema.safeParse({ upload_id: uploadId, overlays: [{ ...music, style: 'neon' }] }).success).toBe(false);
  });

  it('is optional on posts and checked like on stories', () => {
    expect(createPostSchema.parse({ upload_ids: [uploadId] }).music).toBeNull();
    expect(createPostSchema.safeParse({ upload_ids: [uploadId], music: { track_id: trackId, start_ms: 0, duration_ms: 10_000 } }).success).toBe(true);
    expect(createPostSchema.safeParse({ upload_ids: [uploadId], music: { track_id: trackId, start_ms: -1, duration_ms: 10_000 } }).success).toBe(false);
    expect(createPostSchema.safeParse({ upload_ids: [uploadId], music: { track_id: trackId, start_ms: 0, duration_ms: 10_000, url: 'x' } }).success).toBe(false);
  });

  it('escapes LIKE wildcards in the search', () => {
    expect(likePattern('50%_off\\')).toBe('%50\\%\\_off\\\\%');
  });
});

describe('music service', () => {
  it('refuses switched-off tracks and clips that run past the end', async () => {
    const music = service();
    await expect(music.checkClip({ track_id: trackId, start_ms: 0, duration_ms: 15_000 })).resolves.toBeUndefined();
    await expect(music.checkClip({ track_id: trackId, start_ms: 110_000, duration_ms: 15_000 })).rejects.toMatchObject({ code: 'MUSIC_CLIP_INVALID', statusCode: 422 });
    await expect(music.checkClip({ track_id: uploadId, start_ms: 0, duration_ms: 15_000 })).rejects.toMatchObject({ code: 'MUSIC_TRACK_NOT_FOUND', statusCode: 422 });
  });

  it('resolves clips with signed links and caches the track rows', async () => {
    const repo = repository();
    const music = service(repo);
    const clip = { track_id: trackId, start_ms: 0, duration_ms: 10_000 };
    const first = await music.resolveClips([clip, { ...clip, track_id: uploadId }]);
    expect(first.get(trackId)).toEqual({ track_id: trackId, title: 'Morning Run', artist: 'Grow Studio', attribution: null, url: 'https://r2/get/music/morning-run.m4a' });
    expect(first.has(uploadId)).toBe(false);
    await music.resolveClips([clip]);
    expect(repo.findActive).toHaveBeenCalledTimes(1);
  });

  it('never fails the caller when the use cannot be counted', async () => {
    const music = service(repository({ recordUse: vi.fn(async () => { throw new Error('db down'); }) }));
    await expect(music.recordUse(trackId)).resolves.toBeUndefined();
  });

  it('drops music layers without a playable track for viewers', async () => {
    const layers = [
      { type: 'emoji' as const, emoji: '🔥', x: 0.1, y: 0.1, scale: 1, rotation: 0 },
      { type: 'music' as const, track_id: trackId, start_ms: 0, duration_ms: 10_000, style: 'pill' as const, x: 0.5, y: 0.5, scale: 1, rotation: 0 },
    ];
    expect(await musicOverlaysForViewer(layers, null)).toEqual([layers[0]]);
    const resolved = await musicOverlaysForViewer(layers, async () => new Map([[trackId, { title: 'T', artist: 'A', attribution: null, url: 'https://r2/x' }]]));
    expect(resolved[1]).toMatchObject({ type: 'music', title: 'T', artist: 'A', url: 'https://r2/x', start_ms: 0 });
  });
});

describe('music routes', () => {
  it('lists the library with clamped waveform and a next page', async () => {
    const rows = Array.from({ length: 31 }, (_, index) => trackRow({ id: `77777777-7777-4777-8777-${String(index).padStart(12, '0')}` }));
    const repo = repository({ listActive: vi.fn(async () => rows) });
    const response = await app({ repo }).inject({ method: 'GET', url: '/v1/social/music?q=run&genre=energy&sort=new', headers });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.tracks).toHaveLength(30);
    expect(body.next_offset).toBe(30);
    expect(body.tracks[0]).toMatchObject({ title: 'Morning Run', waveform: [10, 50, 100, 0], url: 'https://r2/get/music/morning-run.m4a' });
    expect(body.tracks[0]).not.toHaveProperty('audio_key');
    expect(repo.listActive).toHaveBeenCalledWith({ q: 'run', genre: 'energy', sort: 'new', offset: 0, limit: 31 });
  });

  it('rejects unknown genres and needs a login', async () => {
    expect((await app().inject({ method: 'GET', url: '/v1/social/music?genre=polka', headers })).statusCode).toBe(400);
    expect((await app().inject({ method: 'GET', url: '/v1/social/music' })).statusCode).toBe(401);
  });

  it('is closed by the music and social kill switches', async () => {
    expect((await app({ musicEnabled: false }).inject({ method: 'GET', url: '/v1/social/music', headers })).statusCode).toBe(404);
    expect((await app({ socialEnabled: false }).inject({ method: 'GET', url: '/v1/social/music/genres', headers })).statusCode).toBe(404);
  });

  it('lets only admins list and switch tracks', async () => {
    const repo = repository();
    expect((await app({ repo }).inject({ method: 'GET', url: '/v1/admin/music', headers })).statusCode).toBe(403);
    const list = await app({ repo }).inject({ method: 'GET', url: '/v1/admin/music?status=all', headers: adminHeaders });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toMatchObject({ counts: { active: 1, inactive: 1 }, tracks: [{ license: 'cc0', use_count: 3 }, { is_active: false }] });

    expect((await app({ repo }).inject({ method: 'PATCH', url: `/v1/admin/music/${trackId}`, headers, payload: { is_active: false } })).statusCode).toBe(403);
    const off = await app({ repo }).inject({ method: 'PATCH', url: `/v1/admin/music/${trackId}`, headers: adminHeaders, payload: { is_active: false } });
    expect(off.statusCode).toBe(200);
    expect(off.json().track.is_active).toBe(false);
    expect(repo.setActive).toHaveBeenCalledWith(trackId, false);
    expect((await app({ repo }).inject({ method: 'PATCH', url: `/v1/admin/music/${uploadId}`, headers: adminHeaders, payload: { is_active: true } })).statusCode).toBe(404);
  });
});

describe('music migration', () => {
  it('keeps the library backend-only and the post clip bounded', async () => {
    const sql = (await readFile(new URL('../../../supabase/migrations/20270110120000_social_music.sql', import.meta.url), 'utf8')).toLowerCase();
    expect(sql).not.toMatch(/\bdrop\s+(table|column|constraint|policy|index|function)\b/);
    expect(sql).toContain('alter table public.music_tracks enable row level security');
    expect(sql).toContain('revoke all on table public.music_tracks from public, anon, authenticated');
    expect(sql).not.toMatch(/create policy/);
    expect(sql).not.toMatch(/grant\s+[^;]*to\s+(anon|authenticated)/);
    expect(sql).toContain("audio_key like 'music/%'");
    expect(sql).toContain('music_duration_ms between 5000 and 15000');
  });
});

describe('music import', () => {
  it('reads semicolon and comma lists with quotes', () => {
    expect(parseCsv('\uFEFFfile;title;artist\r\na.mp3;"Run; fast";"Grow ""Studio"""\r\n\r\n')).toEqual([
      { file: 'a.mp3', title: 'Run; fast', artist: 'Grow "Studio"' },
    ]);
    expect(parseCsv('file,title\nb.mp3,Chill')).toEqual([{ file: 'b.mp3', title: 'Chill' }]);
  });

  it('validates licence, genre and file names', () => {
    const row = { file: 'a.mp3', title: 'A', artist: 'B', genre: 'chill', license: 'cc0', source_name: 'Src', source_url: '', attribution: '' };
    expect(musicImportRowSchema.safeParse(row).success).toBe(true);
    expect(musicImportRowSchema.safeParse({ ...row, license: 'cc_by' }).success).toBe(false);
    expect(musicImportRowSchema.safeParse({ ...row, license: 'cc_by', attribution: 'Music by B' }).success).toBe(true);
    expect(musicImportRowSchema.safeParse({ ...row, genre: 'polka' }).success).toBe(false);
    expect(musicImportRowSchema.safeParse({ ...row, file: '../secret.mp3' }).success).toBe(false);
    expect(musicImportRowSchema.safeParse({ ...row, file: 'a.exe' }).success).toBe(false);
  });

  it('scales the loudness bars to 0..100 and checks the length', () => {
    const samples = new Int16Array([0, 0, 100, -200, 0, 50, 0, 0]);
    expect(waveformFromSamples(samples, 4)).toEqual([0, 100, 25, 0]);
    expect(waveformFromSamples(new Int16Array(8), 4)).toEqual([0, 0, 0, 0]);
    expect(durationProblem(4_000)).toMatch(/shorter/);
    expect(durationProblem(60_000)).toBeNull();
    expect(durationProblem(901_000)).toMatch(/longer/);
  });
});
