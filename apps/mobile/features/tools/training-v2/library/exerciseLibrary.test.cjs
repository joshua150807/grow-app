const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const { loadModule } = require('../../../community/testUtils/loadModule.cjs');

const EX = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const EX2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function apiModule(calls = []) {
  return loadModule(path.join(__dirname, 'exerciseLibraryApi.js'), {
    '../../../../services/apiClient': {
      requestApiV1: async (requestPath, options, normalize) => {
        calls.push({ path: requestPath, options });
        return normalize(calls.response ?? {});
      },
    },
  });
}

const labels = () => loadModule(path.join(__dirname, 'exerciseLibraryLabels.js'));
const filters = () => loadModule(path.join(__dirname, 'exerciseLibraryFilter.js'), { './exerciseLibraryLabels': labels() });

function recentModule(store = new Map(), userId = 'user-1') {
  return loadModule(path.join(__dirname, 'exerciseLibraryRecent.js'), {
    '@react-native-async-storage/async-storage': {
      getItem: async (key) => store.get(key) ?? null,
      setItem: async (key, value) => { store.set(key, value); },
    },
    '../../../../services/supabaseClient': {
      supabase: { auth: { getSession: async () => ({ data: { session: userId ? { user: { id: userId } } : null } }) } },
    },
  });
}

test('library cards are normalized defensively', () => {
  const { normalizeLibraryCard } = apiModule();
  assert.equal(normalizeLibraryCard({ id: 'nope' }), null);
  assert.equal(normalizeLibraryCard(null), null);
  const card = normalizeLibraryCard({
    id: EX,
    name: 'Bankdrücken',
    category: 'strength',
    main_muscle: 'chest',
    muscle_group: 'chest',
    equipment: ['barbell', 3, 'bench'],
    equipment_groups: ['barbell'],
    goals: ['strength'],
    image_url: 'http://insecure.example/a.jpg',
    has_video: 'yes',
    is_favorite: true,
  });
  assert.deepEqual(card.equipment, ['barbell', 'bench']);
  assert.equal(card.imageUrl, null);
  assert.equal(card.hasVideo, false);
  assert.equal(card.isFavorite, true);
});

test('the detail keeps steps, mistakes, safety, https media and similar cards', () => {
  const { normalizeLibraryDetail } = apiModule();
  const detail = normalizeLibraryDetail({ exercise: {
    id: EX,
    name: 'Bankdrücken',
    steps: ['Eins', 2, 'Zwei'],
    common_mistakes: ['Fehler'],
    safety_notes: 'Vorsicht',
    video_url: 'https://media.example/v.mp4',
    image_url: 'https://media.example/image.webp',
    thumb_url: 'https://media.example/thumb.webp',
    similar: [{ id: EX2, name: 'Schrägbank' }, { id: 'x' }],
  } });
  assert.deepEqual(detail.steps, ['Eins', 'Zwei']);
  assert.equal(detail.videoUrl, 'https://media.example/v.mp4');
  assert.equal(detail.imageUrl, 'https://media.example/image.webp');
  assert.equal(detail.thumbUrl, 'https://media.example/thumb.webp');
  assert.equal(detail.safetyNotes, 'Vorsicht');
  assert.deepEqual(detail.similar.map((item) => item.id), [EX2]);
  assert.equal(normalizeLibraryDetail({}), null);
});

test('filters become API queries without unknown or empty values', () => {
  const { libraryQuery } = apiModule();
  assert.deepEqual(libraryQuery({ search: '  bank ', muscleGroup: 'chest', favorites: true }, 30), {
    q: 'bank', muscle_group: 'chest', favorites: 'true', offset: 30,
  });
  assert.deepEqual(libraryQuery({ search: '   ', ids: ['bad', EX, EX2] }), { ids: `${EX},${EX2}` });
  assert.deepEqual(libraryQuery({}), {});
});

test('the API client calls the /v1 library endpoints', async () => {
  const calls = [];
  const api = apiModule(calls);
  calls.response = { is_favorite: true };
  assert.equal(await api.setLibraryFavorite(EX, true), true);
  calls.response = {};
  await api.setLibraryFavorite(EX, false);
  await api.loadLibraryExercise(EX);
  await api.loadLibraryExercises({ goal: 'rehab' }, 0);
  assert.deepEqual(await api.loadLibraryExercisesByIds(['bad']), []);
  assert.deepEqual(calls.map((call) => [call.path, call.options.method ?? 'GET']), [
    [`/v1/training/library/favorites/${EX}`, 'PUT'],
    [`/v1/training/library/favorites/${EX}`, 'DELETE'],
    [`/v1/training/library/exercises/${EX}`, 'GET'],
    ['/v1/training/library/exercises', 'GET'],
  ]);
  assert.deepEqual(calls[3].options.query, { goal: 'rehab' });
});

test('the home payload is normalized', () => {
  const { normalizeLibraryHome } = apiModule();
  const home = normalizeLibraryHome({
    muscle_groups: [{ key: 'chest', label: 'Brust', count: '13' }, { label: 'kein key' }],
    popular: [{ id: EX, name: 'A' }],
    favorite_count: 2,
  });
  assert.deepEqual(home.muscleGroups, [{ key: 'chest', label: 'Brust', count: 13 }]);
  assert.equal(home.popular.length, 1);
  assert.equal(home.favoriteCount, 2);
  assert.deepEqual(normalizeLibraryHome(null).goals, []);
});

test('the library shows the seven muscle groups, six equipment groups and four goals of the design', () => {
  const lib = labels();
  assert.deepEqual(lib.MUSCLE_GROUPS.map((group) => group.label), ['Brust', 'Rücken', 'Beine', 'Schultern', 'Arme', 'Bauch', 'Gesäß']);
  assert.deepEqual(lib.EQUIPMENT_GROUPS.map((group) => group.label), ['Körpergewicht', 'Kurzhanteln', 'Langhantel', 'Kabelzug', 'Maschinen', 'Sonstiges']);
  assert.deepEqual(lib.GOALS.map((goal) => goal.label), ['Muskelaufbau', 'Kraft', 'Dehnung & Mobilität', 'Rehabilitation']);
  assert.equal(lib.equipmentText([]), 'Ohne Equipment');
  assert.equal(lib.equipmentText(['barbell', 'bench', 'squat_rack']), 'Langhantel · Bank +1');
  assert.equal(lib.cardMuscleText({ mainMuscle: null, category: 'cardio' }), 'Cardio');
  assert.equal(lib.filterTitle({ favorites: true }), 'Favoriten');
  assert.equal(lib.filterTitle({ goal: 'rehab' }), 'Rehabilitation');
  assert.equal(lib.filterTitle({}), 'Alle Übungen');
});

test('every muscle and equipment value of the training taxonomy has a German label', () => {
  const lib = labels();
  const shared = fs.readFileSync(path.resolve(__dirname, '../../../../../../packages/shared/src/training/enums.ts'), 'utf8');
  const enumValues = (name) => {
    const match = shared.match(new RegExp(`${name} = z\\.enum\\(\\[([^\\]]+)\\]`));
    assert.ok(match, `${name} not found`);
    return [...match[1].matchAll(/'([a-z_]+)'/g)].map((item) => item[1]);
  };
  for (const muscle of enumValues('systemExerciseMuscleSchema')) assert.ok(lib.MUSCLE_LABELS[muscle], muscle);
  for (const item of enumValues('systemExerciseEquipmentSchema')) assert.ok(lib.EQUIPMENT_LABELS[item], item);
});

test('route params become a filter with known values only, and back', () => {
  const { filterFromParams, filterToParams, activeFilterCount } = filters();
  const filter = filterFromParams({ muscleGroup: 'chest', equipmentGroup: 'spaceship', goal: ['rehab'], favorites: '1', search: 'x'.repeat(80) });
  assert.equal(filter.muscleGroup, 'chest');
  assert.equal(filter.equipmentGroup, null);
  assert.equal(filter.goal, 'rehab');
  assert.equal(filter.favorites, true);
  assert.equal(filter.search.length, 60);
  assert.equal(activeFilterCount(filter), 3);
  assert.deepEqual(filterToParams({ muscleGroup: 'chest', goal: 'nope', favorites: true, search: '  ' }), { muscleGroup: 'chest', favorites: '1' });
});

test('"Zuletzt angesehen" keeps the newest twelve valid ids per account', async () => {
  const { pushRecent, parseRecent, RECENT_LIMIT } = recentModule();
  assert.deepEqual(pushRecent([EX, EX2], EX2), [EX2, EX]);
  assert.deepEqual(pushRecent(['bad', EX], 'also-bad'), [EX]);
  const many = Array.from({ length: 20 }, (_, index) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(index).padStart(12, '0')}`);
  assert.equal(pushRecent(many, EX).length, RECENT_LIMIT);
  assert.deepEqual(parseRecent('{broken'), []);

  const store = new Map();
  const mine = recentModule(store, 'user-1');
  await mine.rememberRecentExercise(EX);
  await mine.rememberRecentExercise(EX2);
  assert.deepEqual(await mine.loadRecentExerciseIds(), [EX2, EX]);
  assert.deepEqual(await recentModule(store, 'user-2').loadRecentExerciseIds(), []);
  assert.deepEqual(await recentModule(store, null).loadRecentExerciseIds(), []);
});

test('the library screens follow the design and keep the normal tab bar', () => {
  const read = (relative) => fs.readFileSync(path.resolve(__dirname, relative), 'utf8');
  const home = read('../screens/TrainingV2LibraryScreen.jsx');
  for (const text of ['Übungsbibliothek', 'Finde Übungen, lerne die richtige Technik und verstehe deine Muskulatur.',
    'Muskelgruppen', 'Beliebte Übungen', 'Nach Equipment', 'Übung nach Ziel filtern', 'Zuletzt angesehen']) {
    assert.ok(home.includes(text), text);
  }
  const screens = ['../screens/TrainingV2LibraryScreen.jsx', '../screens/TrainingV2LibraryListScreen.jsx', '../screens/TrainingV2LibraryExerciseScreen.jsx'];
  for (const file of screens) {
    const source = read(file);
    assert.match(source, /router\.back\(\)/, file);
    assert.doesNotMatch(source, /tabBarStyle|BottomTabBar|supabase\.from|fetch\(/, file);
  }
  const detail = read('../screens/TrainingV2LibraryExerciseScreen.jsx');
  assert.match(detail, /useVideoPlayer/);
  assert.match(detail, /rememberRecentExercise/);
  assert.match(detail, /Häufige Fehler/);
});

test('media stays light: thumbnails in lists, image under the video until its first frame, small list window', () => {
  const read = (relative) => fs.readFileSync(path.resolve(__dirname, relative), 'utf8');
  const parts = read('./ExerciseLibraryParts.jsx');
  assert.match(parts, /resizeMethod="resize"/);
  assert.match(parts, /export function ExerciseDetailImage/);
  assert.match(parts, /thumbUrl/);
  const detail = read('../screens/TrainingV2LibraryExerciseScreen.jsx');
  assert.match(detail, /onFirstFrameRender/);
  assert.match(detail, /ExerciseDetailImage/);
  const list = read('../screens/TrainingV2LibraryListScreen.jsx');
  assert.match(list, /windowSize=\{7\}/);
  assert.match(list, /removeClippedSubviews/);
});
