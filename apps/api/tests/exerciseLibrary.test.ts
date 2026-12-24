import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import {
  createExerciseLibraryRepository,
  escapeLike,
  type ExerciseLibraryRepository,
  type LibraryRow,
} from '../src/modules/exerciseLibrary/exerciseLibraryRepository.js';
import { createExerciseLibraryService } from '../src/modules/exerciseLibrary/exerciseLibraryService.js';
import {
  EQUIPMENT_GROUP_KEYS,
  LIBRARY_PAGE_SIZE,
  MUSCLE_GROUPS,
  POPULAR_FALLBACK,
  equipmentGroupsOf,
  libraryListQuerySchema,
  linesOf,
  muscleGroupOf,
} from '../src/modules/exerciseLibrary/exerciseLibrarySchemas.js';
import type { MediaStorage } from '../src/modules/media/r2Storage.js';
import sharp from 'sharp';
import {
  MEDIA_CACHE_CONTROL,
  checkMediaFile,
  isSystemKey,
  mediaKeys,
  parseMediaFileName,
  thumbKeyFor,
} from '../src/modules/exerciseLibrary/exerciseMedia.js';
import { mediaListCsv, mediaPriority } from '../src/modules/exerciseLibrary/exerciseMediaList.js';
import { IMAGE_EDGE, THUMB_EDGE, processExerciseImage, videoArgs } from '../src/modules/exerciseLibrary/exerciseMediaProcessing.js';
import { planFolder, uploadExerciseMedia } from '../src/modules/exerciseLibrary/exerciseMediaUpload.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const verify: AuthTokenVerifier = async (token) => (token === 'me' ? me : null);
const headers = { authorization: 'Bearer me' };
const EX = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const EX2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const MUSCLES = ['abs', 'abductors', 'adductors', 'biceps', 'calves', 'chest', 'forearms', 'front_delts', 'glutes', 'hamstrings',
  'hip_flexors', 'lats', 'lower_back', 'obliques', 'quadriceps', 'rear_delts', 'side_delts', 'traps', 'triceps', 'upper_back'];

function row(overrides: Partial<LibraryRow> = {}): LibraryRow {
  return {
    id: EX,
    system_key: 'barbell_bench_press',
    name: 'Bankdrücken',
    category: 'strength',
    load_type: 'total_weight',
    main_muscle: 'chest',
    supporting_muscles: ['triceps', 'front_delts'],
    equipment: ['barbell', 'bench'],
    goals: ['muscle_building', 'strength', 'unknown_goal'],
    difficulty: 'intermediate',
    is_home: false,
    is_gym: true,
    image_key: 'exercises/barbell_bench_press/image.jpg',
    video_key: 'exercises/barbell_bench_press/video.mp4',
    execution_instructions: 'Lege dich auf die Bank.\n\n  Senke die Stange zur Brust. \nDrücke sie hoch.',
    common_mistakes: 'Po hebt ab.\nEllbogen zu weit außen.',
    safety_notes: '  Mit Spotter trainieren.  ',
    is_favorite: false,
    ...overrides,
  };
}

function repository(overrides: Partial<ExerciseLibraryRepository> = {}): ExerciseLibraryRepository {
  return {
    list: vi.fn(async () => ({ rows: [row()], hasMore: false })),
    find: vi.fn(async (_user: string, id: string) => (id === EX ? row() : null)),
    similar: vi.fn(async () => [row({ id: EX2, name: 'Schrägbankdrücken', video_key: null, image_key: null })]),
    popular: vi.fn(async () => [row()]),
    bySystemKeys: vi.fn(async () => [row(), row({ id: EX2, system_key: 'pull_up', name: 'Klimmzug', main_muscle: 'lats' })]),
    catalogFacts: vi.fn(async () => [
      { main_muscle: 'chest', equipment: ['barbell', 'bench'], goals: ['muscle_building', 'strength'], load_type: 'total_weight' },
      { main_muscle: 'lats', equipment: ['pull_up_bar'], goals: ['muscle_building'], load_type: 'added_weight_only' },
      { main_muscle: 'glutes', equipment: ['mat'], goals: ['rehab', 'mobility'], load_type: 'bodyweight_only' },
      { main_muscle: null, equipment: ['treadmill'], goals: [], load_type: 'no_weight_tracking' },
      { main_muscle: 'front_delts', equipment: [], goals: ['muscle_building'], load_type: 'total_weight' },
    ]),
    favoriteCount: vi.fn(async () => 3),
    addFavorite: vi.fn(async (_user: string, id: string) => id === EX),
    removeFavorite: vi.fn(async () => undefined),
    listMedia: vi.fn(async () => []),
    findMedia: vi.fn(async () => null),
    setMedia: vi.fn(async () => true),
    ...overrides,
  };
}

function storage(): MediaStorage {
  return {
    createReadUrl: vi.fn(async (key: string) => `https://media.example/${key}?sig=1`),
  } as unknown as MediaStorage;
}

function app(repo = repository(), store: MediaStorage | null = storage()) {
  return buildApp({
    authTokenVerifier: verify,
    rateLimit: { disabled: true },
    exerciseLibraryService: createExerciseLibraryService({ repository: repo, storage: store }),
  });
}

describe('exercise library groups', () => {
  it('maps every training muscle to exactly one of the seven groups', () => {
    for (const muscle of MUSCLES) {
      const groups = Object.values(MUSCLE_GROUPS).filter((group) => (group.muscles as readonly string[]).includes(muscle));
      expect(groups, muscle).toHaveLength(1);
    }
    expect(muscleGroupOf('lower_back')).toBe('back');
    expect(muscleGroupOf(null)).toBeNull();
  });

  it('puts exercises into equipment groups', () => {
    expect(equipmentGroupsOf([])).toEqual(['bodyweight']);
    expect(equipmentGroupsOf(['mat', 'pull_up_bar'])).toEqual(['bodyweight', 'other']);
    expect(equipmentGroupsOf(['dumbbell', 'bench'])).toEqual(['dumbbells']);
    expect(equipmentGroupsOf(['barbell', 'landmine'])).toEqual(['barbell', 'other']);
    expect(equipmentGroupsOf(['treadmill'])).toEqual(['machines']);
    expect(equipmentGroupsOf(['cable'])).toEqual(['cable']);
    // Grow plan exercises without fixed equipment ("Schulterdrücken") are not bodyweight exercises.
    expect(equipmentGroupsOf([], 'total_weight')).toEqual([]);
    expect(equipmentGroupsOf([], 'bodyweight_only')).toEqual(['bodyweight']);
    expect(equipmentGroupsOf(['dip_bars'], 'added_weight_only')).toEqual(['bodyweight', 'other']);
    expect(EQUIPMENT_GROUP_KEYS).toHaveLength(6);
  });

  it('splits stored text into lines', () => {
    expect(linesOf('a\n\n b \n')).toEqual(['a', 'b']);
    expect(linesOf(null)).toEqual([]);
  });

  it('validates list queries strictly', () => {
    expect(libraryListQuerySchema.parse({ ids: `${EX}, ${EX2},${EX}` }).ids).toEqual([EX, EX2]);
    expect(libraryListQuerySchema.parse({ favorites: 'true' }).favorites).toBe(true);
    expect(libraryListQuerySchema.safeParse({ ids: 'not-a-uuid' }).success).toBe(false);
    expect(libraryListQuerySchema.safeParse({ muscle_group: 'neck' }).success).toBe(false);
    expect(libraryListQuerySchema.safeParse({ goal: 'cardio' }).success).toBe(false);
    expect(libraryListQuerySchema.safeParse({ offset: '5000' }).success).toBe(false);
    expect(libraryListQuerySchema.safeParse({ scope: 'private' }).success).toBe(false);
    expect(libraryListQuerySchema.safeParse({ q: 'x'.repeat(61) }).success).toBe(false);
  });

  it('escapes LIKE wildcards in searches', () => {
    expect(escapeLike('50%_a\\b')).toBe('50\\%\\_a\\\\b');
  });
});

describe('exercise library routes', () => {
  it('requires a login', async () => {
    const server = await app();
    const response = await server.inject({ method: 'GET', url: '/v1/training/library/home' });
    expect(response.statusCode).toBe(401);
    await server.close();
  });

  it('returns groups, goals, popular exercises and the favorite count', async () => {
    const repo = repository();
    const server = await app(repo);
    const response = await server.inject({ method: 'GET', url: '/v1/training/library/home', headers });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.muscle_groups.map((group: { key: string }) => group.key)).toEqual(['chest', 'back', 'legs', 'shoulders', 'arms', 'abs', 'glutes']);
    expect(body.muscle_groups.find((group: { key: string }) => group.key === 'chest')).toEqual({ key: 'chest', label: 'Brust', count: 1 });
    expect(body.equipment_groups.find((group: { key: string }) => group.key === 'bodyweight').count).toBe(2);
    expect(body.equipment_groups.find((group: { key: string }) => group.key === 'machines').count).toBe(1);
    expect(body.goals.find((goal: { key: string }) => goal.key === 'rehab')).toEqual({ key: 'rehab', label: 'Rehabilitation', count: 1 });
    // One used exercise, filled up from the curated list without duplicates.
    expect(body.popular.map((card: { id: string }) => card.id)).toEqual([EX, EX2]);
    expect(repo.bySystemKeys).toHaveBeenCalledWith(me.id, POPULAR_FALLBACK);
    expect(body.popular[0]).toMatchObject({
      muscle_group: 'chest',
      equipment_groups: ['barbell'],
      goals: ['muscle_building', 'strength'],
      image_url: 'https://media.example/exercises/barbell_bench_press/image.jpg?sig=1', // not a script key: no thumbnail
      has_video: true,
      is_favorite: false,
    });
    expect(body.favorite_count).toBe(3);
    await server.close();
  });

  it('still answers when the usage query fails', async () => {
    const server = await app(repository({ popular: vi.fn(async () => { throw new Error('no table'); }) }));
    const response = await server.inject({ method: 'GET', url: '/v1/training/library/home', headers });
    expect(response.statusCode).toBe(200);
    expect(response.json().popular).toHaveLength(2);
    await server.close();
  });

  it('lists with filters and pages', async () => {
    const repo = repository({ list: vi.fn(async () => ({ rows: [row()], hasMore: true })) });
    const server = await app(repo);
    const response = await server.inject({
      method: 'GET',
      url: '/v1/training/library/exercises?q=bank&muscle_group=chest&equipment_group=barbell&goal=strength&offset=30',
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().next_offset).toBe(30 + LIBRARY_PAGE_SIZE);
    expect(repo.list).toHaveBeenCalledWith(me.id, expect.objectContaining({
      q: 'bank', muscle_group: 'chest', equipment_group: 'barbell', goal: 'strength', offset: 30,
    }));
    await server.close();
  });

  it('never pages an id list', async () => {
    const server = await app(repository({ list: vi.fn(async () => ({ rows: [row()], hasMore: true })) }));
    const response = await server.inject({ method: 'GET', url: `/v1/training/library/exercises?ids=${EX}`, headers });
    expect(response.json().next_offset).toBeNull();
    await server.close();
  });

  it('rejects invalid list queries with 400', async () => {
    const server = await app();
    const response = await server.inject({ method: 'GET', url: '/v1/training/library/exercises?goal=cardio', headers });
    expect(response.statusCode).toBe(400);
    await server.close();
  });

  it('returns the detail with steps, mistakes, media urls and similar exercises', async () => {
    const repo = repository();
    const server = await app(repo);
    const response = await server.inject({ method: 'GET', url: `/v1/training/library/exercises/${EX}`, headers });
    expect(response.statusCode).toBe(200);
    const { exercise } = response.json();
    expect(exercise.steps).toEqual(['Lege dich auf die Bank.', 'Senke die Stange zur Brust.', 'Drücke sie hoch.']);
    expect(exercise.common_mistakes).toHaveLength(2);
    expect(exercise.safety_notes).toBe('Mit Spotter trainieren.');
    expect(exercise.video_url).toBe('https://media.example/exercises/barbell_bench_press/video.mp4?sig=1');
    expect(exercise.supporting_muscles).toEqual(['triceps', 'front_delts']);
    expect(exercise.similar).toEqual([expect.objectContaining({ id: EX2, image_url: null, has_video: false })]);
    expect(repo.similar).toHaveBeenCalledWith(me.id, expect.objectContaining({ id: EX }), ['chest']);
    await server.close();
  });

  it('sends the small thumbnail on cards and the full image only on the detail', async () => {
    const scripted = row({ image_key: 'exercises/barbell_bench_press/image-1234abcd.webp' });
    const repo = repository({
      list: vi.fn(async () => ({ rows: [scripted], hasMore: false })),
      find: vi.fn(async () => scripted),
      similar: vi.fn(async () => [{ ...scripted, id: EX2 }]),
    });
    const server = await app(repo);
    const list = await server.inject({ method: 'GET', url: '/v1/training/library/exercises', headers });
    expect(list.json().exercises[0].image_url).toBe('https://media.example/exercises/barbell_bench_press/thumb-1234abcd.webp?sig=1');
    const detail = (await server.inject({ method: 'GET', url: `/v1/training/library/exercises/${EX}`, headers })).json().exercise;
    expect(detail.image_url).toBe('https://media.example/exercises/barbell_bench_press/image-1234abcd.webp?sig=1');
    expect(detail.thumb_url).toBe('https://media.example/exercises/barbell_bench_press/thumb-1234abcd.webp?sig=1');
    expect(detail.similar[0].image_url).toContain('/thumb-1234abcd.webp');
    await server.close();
  });

  it('signs media links for a stable day so the app cache hits', async () => {
    const store = storage();
    const server = await app(repository(), store);
    await server.inject({ method: 'GET', url: `/v1/training/library/exercises/${EX}`, headers });
    expect(store.createReadUrl).toHaveBeenCalledWith(expect.any(String), 86400, { stableSeconds: 86400 });
    await server.close();
  });

  it('works without media storage (placeholders in the app)', async () => {
    const server = await app(repository(), null);
    const response = await server.inject({ method: 'GET', url: `/v1/training/library/exercises/${EX}`, headers });
    expect(response.json().exercise).toMatchObject({ image_url: null, video_url: null, has_video: true });
    await server.close();
  });

  it('answers 404 for unknown or invisible exercises and 400 for bad ids', async () => {
    const server = await app();
    expect((await server.inject({ method: 'GET', url: `/v1/training/library/exercises/${EX2}`, headers })).statusCode).toBe(404);
    expect((await server.inject({ method: 'GET', url: '/v1/training/library/exercises/abc', headers })).statusCode).toBe(400);
    await server.close();
  });

  it('adds and removes favorites for the logged-in user only', async () => {
    const repo = repository();
    const server = await app(repo);
    const added = await server.inject({ method: 'PUT', url: `/v1/training/library/favorites/${EX}`, headers });
    expect(added.statusCode).toBe(200);
    expect(added.json()).toEqual({ exercise_id: EX, is_favorite: true });
    expect(repo.addFavorite).toHaveBeenCalledWith(me.id, EX);
    const missing = await server.inject({ method: 'PUT', url: `/v1/training/library/favorites/${EX2}`, headers });
    expect(missing.statusCode).toBe(404);
    const removed = await server.inject({ method: 'DELETE', url: `/v1/training/library/favorites/${EX}`, headers });
    expect(removed.json()).toEqual({ exercise_id: EX, is_favorite: false });
    expect(repo.removeFavorite).toHaveBeenCalledWith(me.id, EX);
    await server.close();
  });
});

describe('exercise library repository SQL', () => {
  function capture() {
    const calls: Array<{ sql: string; values: unknown[] }> = [];
    const db = { query: vi.fn(async (sql: string, values: unknown[] = []) => { calls.push({ sql, values }); return { rows: [], rowCount: 0 }; }) };
    return { calls, repo: createExerciseLibraryRepository(db as never) };
  }

  it('only shows active system exercises and binds all filters', async () => {
    const { calls, repo } = capture();
    await repo.list(me.id, { q: '50%', muscle_group: 'arms', equipment_group: 'bodyweight', goal: 'rehab', favorites: true, offset: 0 });
    const { sql, values } = calls[0]!;
    expect(sql).toContain(`e.scope = 'system' and e.status = 'active'`);
    expect(sql).not.toContain('50%');
    expect(values).toContain('%50\\%%');
    expect(values).toContainEqual(['biceps', 'triceps', 'forearms']);
    expect(sql).toContain('not (e.equipment &&');
    expect(sql).toContain('e.load_type <> all(');
    expect(values).toContainEqual(['total_weight', 'per_hand', 'per_side']);
    expect(sql).toContain('f.user_id = $1');
    expect(values[0]).toBe(me.id);
  });

  it('keeps the order of an id list', async () => {
    const { calls, repo } = capture();
    await repo.list(me.id, { ids: [EX2, EX], offset: 0 });
    expect(calls[0]!.sql).toContain('array_position(');
  });

  it('adds favorites only for visible system exercises', async () => {
    const { calls, repo } = capture();
    expect(await repo.addFavorite(me.id, EX)).toBe(false);
    expect(calls[0]!.sql).toContain(`e.scope = 'system' and e.status = 'active'`);
    expect(calls[0]!.sql).toContain('on conflict (user_id, exercise_id) do nothing');
  });
});

describe('exercise library migration', () => {
  it('keeps the favorites table backend-only and media keys in the exercises/ prefix', async () => {
    const sql = await readFile(new URL('../../../supabase/migrations/20270112120000_training_v2_exercise_library.sql', import.meta.url), 'utf8');
    expect(sql).toContain('alter table public.training_exercise_favorites_v2 enable row level security');
    expect(sql).toMatch(/revoke all on (table )?public\.training_exercise_favorites_v2 from public, anon, authenticated/);
    expect(sql).toContain('^exercises/');
    for (const key of POPULAR_FALLBACK) expect(sql, key).toContain(`'${key}'`);
  });
});

describe('exercise media upload rules', () => {
  it('accepts known source files within the size limits', () => {
    expect(checkMediaFile('image', 'a.JPEG', 1000)).toBeNull();
    expect(checkMediaFile('video', 'clip.mov', 100 * 1024 * 1024)).toBeNull();
    expect(checkMediaFile('image', 'a.gif', 1000)).toMatch(/unsupported/);
    expect(checkMediaFile('image', 'a.mp4', 1000)).toMatch(/unsupported/);
    expect(checkMediaFile('image', 'a.png', 31 * 1024 * 1024)).toMatch(/larger/);
    expect(checkMediaFile('video', 'a.mp4', 0)).toMatch(/empty/);
    expect(isSystemKey('barbell_bench_press')).toBe(true);
    expect(isSystemKey('../etc')).toBe(false);
  });

  it('builds keys the migration allows, with the thumbnail next to the image', () => {
    const keys = mediaKeys('bird_dog', '1234ABCD-0000-4000-8000-000000000000');
    expect(keys).toEqual({
      image: 'exercises/bird_dog/image-1234abcd.webp',
      thumb: 'exercises/bird_dog/thumb-1234abcd.webp',
      video: 'exercises/bird_dog/video-1234abcd.mp4',
    });
    for (const key of Object.values(keys)) expect(key).toMatch(/^exercises\/[A-Za-z0-9_./-]+$/);
    expect(thumbKeyFor(keys.image)).toBe(keys.thumb);
    expect(thumbKeyFor('exercises/bird_dog/manual.jpg')).toBeNull();
    expect(thumbKeyFor(null)).toBeNull();
  });

  it('reads exercise names from file names', () => {
    expect(parseMediaFileName('Bird_Dog.JPG')).toEqual({ systemKey: 'bird_dog', kind: 'image' });
    expect(parseMediaFileName('bird_dog.mov')).toEqual({ systemKey: 'bird_dog', kind: 'video' });
    expect(parseMediaFileName('bird dog.jpg')).toBeNull();
    expect(parseMediaFileName('notes.txt')).toBeNull();
  });

  it('plans a folder upload and explains every skipped file', () => {
    const media = new Map([
      ['bird_dog', { image_key: null, video_key: null }],
      ['push_up', { image_key: 'exercises/push_up/image-aaaaaaaa.webp', video_key: null }],
    ]);
    const files = ['bird_dog.jpg', 'bird_dog.mp4', 'push_up.png', 'push_up.mov', 'unknown_move.jpg', 'readme.txt', '.DS_Store', 'bird_dog.webp'];
    const plan = planFolder(files, media, { onlyMissing: true });
    expect(plan.jobs).toEqual([
      { systemKey: 'bird_dog', imagePath: 'bird_dog.jpg', videoPath: 'bird_dog.mp4' },
      { systemKey: 'push_up', videoPath: 'push_up.mov' },
    ]);
    expect(plan.skipped.map((item) => item.file).sort()).toEqual(['bird_dog.webp', 'push_up.png', 'readme.txt', 'unknown_move.jpg']);
    expect(planFolder(['push_up.png'], media).jobs).toEqual([{ systemKey: 'push_up', imagePath: 'push_up.png' }]);
  });

  it('uploads cacheable files, links them and only then deletes the old ones', async () => {
    const order: string[] = [];
    const storage = {
      putObject: vi.fn(async (key: string, _body: Uint8Array, type: string, options?: { cacheControl?: string }) => {
        order.push(`put ${key.split('/').pop()!.split('-')[0]} ${type} ${options?.cacheControl}`);
      }),
      deleteObject: vi.fn(async (key: string) => { order.push(`delete ${key}`); }),
    };
    const setMedia = vi.fn(async () => { order.push('link'); return true; });
    const deps = {
      storage,
      setMedia,
      readBytes: async () => new Uint8Array([1]),
      processImage: async () => ({ image: new Uint8Array(10), thumb: new Uint8Array(2) }),
      processVideo: async () => ({ video: new Uint8Array(50), poster: new Uint8Array([9]) }),
    };
    const current = { image_key: 'exercises/bird_dog/image-11111111.webp', video_key: 'exercises/bird_dog/video-11111111.mp4' };
    const linked = await uploadExerciseMedia(deps, { systemKey: 'bird_dog', imagePath: 'a.jpg', videoPath: 'a.mp4' }, current);
    expect(linked.image_key).toMatch(/^exercises\/bird_dog\/image-[0-9a-f]{8}\.webp$/);
    expect(order).toEqual([
      `put video video/mp4 ${MEDIA_CACHE_CONTROL}`,
      `put thumb image/webp ${MEDIA_CACHE_CONTROL}`,
      `put image image/webp ${MEDIA_CACHE_CONTROL}`,
      'link',
      'delete exercises/bird_dog/image-11111111.webp',
      'delete exercises/bird_dog/thumb-11111111.webp',
      'delete exercises/bird_dog/video-11111111.mp4',
    ]);
  });

  it('uses the video still as image only when the exercise has no image yet', async () => {
    const processImage = vi.fn(async () => ({ image: new Uint8Array(1), thumb: new Uint8Array(1) }));
    const deps = {
      storage: { putObject: vi.fn(async () => undefined), deleteObject: vi.fn(async () => undefined) },
      setMedia: vi.fn(async () => true),
      processImage,
      processVideo: async () => ({ video: new Uint8Array(1), poster: new Uint8Array([7]) }),
    };
    const none = await uploadExerciseMedia(deps, { systemKey: 'bird_dog', videoPath: 'a.mp4' }, { image_key: null, video_key: null });
    expect(processImage).toHaveBeenCalledWith(new Uint8Array([7]));
    expect(none.image_key).toBeDefined();
    processImage.mockClear();
    const kept = await uploadExerciseMedia(deps, { systemKey: 'bird_dog', videoPath: 'a.mp4' }, { image_key: 'exercises/bird_dog/image-11111111.webp', video_key: null });
    expect(processImage).not.toHaveBeenCalled();
    expect(kept.image_key).toBeUndefined();
    expect(deps.storage.deleteObject).not.toHaveBeenCalled();
  });

  it('shrinks images to a square WebP and a small thumbnail', async () => {
    const input = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: { r: 30, g: 20, b: 10 } } }).jpeg().toBuffer();
    const { image, thumb } = await processExerciseImage(new Uint8Array(input));
    const imageMeta = await sharp(image).metadata();
    const thumbMeta = await sharp(thumb).metadata();
    expect([imageMeta.format, imageMeta.width, imageMeta.height]).toEqual(['webp', IMAGE_EDGE, IMAGE_EDGE]);
    expect([thumbMeta.format, thumbMeta.width, thumbMeta.height]).toEqual(['webp', THUMB_EDGE, THUMB_EDGE]);
    expect(thumb.byteLength).toBeLessThan(60 * 1024);
    await expect(processExerciseImage(new Uint8Array([1, 2, 3]))).rejects.toThrow();
  });

  it('encodes videos as streamable H.264 without sound', () => {
    const args = videoArgs('in.mov', 'out.mp4');
    expect(args).toEqual(expect.arrayContaining(['-an', '-movflags', '+faststart', 'libx264', '-t', '40']));
    expect(args.join(' ')).toContain("scale='min(720,iw)':-2");
  });

  it('writes the designer checklist sorted by priority', () => {
    const csv = mediaListCsv([
      { system_key: 'childs_pose', name: 'Kindhaltung', category: 'stretching', main_muscle: 'lower_back', equipment: ['mat'], image_key: null, video_key: null },
      { system_key: 'arnold_press', name: 'Arnold Press', category: 'strength', main_muscle: 'front_delts', equipment: ['dumbbell', 'bench'], image_key: 'x', video_key: null },
      { system_key: 'barbell_bench_press', name: 'Bankdrücken; schwer', category: 'strength', main_muscle: 'chest', equipment: ['barbell'], image_key: null, video_key: null },
    ]);
    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe('prioritaet;system_key;name;kategorie;muskelgruppe;hauptmuskel;equipment;bild_datei;video_datei;bild_da;video_da');
    expect(lines[1]).toBe('1;barbell_bench_press;"Bankdrücken; schwer";Kraft;Brust;Brust;Langhantel;barbell_bench_press.jpg;barbell_bench_press.mp4;nein;nein');
    expect(lines[2]).toMatch(/^2;arnold_press;.*;ja;nein$/);
    expect(lines[3]).toMatch(/^3;childs_pose;Kindhaltung;Dehnung;Rücken;/);
    expect(mediaPriority({ system_key: 'push_up', category: 'strength' })).toBe(1);
  });
});
