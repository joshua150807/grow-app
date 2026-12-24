import { requestApiV1 } from '../../../../services/apiClient';

// Übungsbibliothek: /v1/training/library (system exercises, details with media, favorites).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const httpsUrl = (value) => (typeof value === 'string' && value.startsWith('https://') ? value : null);
const strings = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string') : []);
const text = (value) => (typeof value === 'string' ? value : '');

export function normalizeLibraryCard(raw) {
  if (!raw || typeof raw.id !== 'string' || !UUID.test(raw.id)) return null;
  return {
    id: raw.id,
    name: text(raw.name) || 'Übung',
    category: text(raw.category) || null,
    mainMuscle: text(raw.main_muscle) || null,
    muscleGroup: text(raw.muscle_group) || null,
    equipment: strings(raw.equipment),
    equipmentGroups: strings(raw.equipment_groups),
    goals: strings(raw.goals),
    difficulty: text(raw.difficulty) || null,
    imageUrl: httpsUrl(raw.image_url),
    hasVideo: raw.has_video === true,
    isFavorite: raw.is_favorite === true,
  };
}

const cards = (value) => (Array.isArray(value) ? value : []).map(normalizeLibraryCard).filter(Boolean);
const counts = (value) => (Array.isArray(value) ? value : [])
  .filter((item) => item && typeof item.key === 'string')
  .map((item) => ({ key: item.key, label: text(item.label), count: Number(item.count) || 0 }));

export function normalizeLibraryHome(payload) {
  return {
    muscleGroups: counts(payload?.muscle_groups),
    equipmentGroups: counts(payload?.equipment_groups),
    goals: counts(payload?.goals),
    popular: cards(payload?.popular),
    favoriteCount: Number(payload?.favorite_count) || 0,
  };
}

export function normalizeLibraryPage(payload) {
  return {
    exercises: cards(payload?.exercises),
    nextOffset: Number.isInteger(payload?.next_offset) ? payload.next_offset : null,
  };
}

export function normalizeLibraryDetail(payload) {
  const raw = payload?.exercise;
  const card = normalizeLibraryCard(raw);
  if (!card) return null;
  return {
    ...card,
    supportingMuscles: strings(raw.supporting_muscles),
    loadType: text(raw.load_type) || null,
    isHome: raw.is_home === true,
    isGym: raw.is_gym === true,
    steps: strings(raw.steps),
    commonMistakes: strings(raw.common_mistakes),
    safetyNotes: text(raw.safety_notes) || null,
    // imageUrl (from the card) is the full image here; thumbUrl is the small one the cards
    // already loaded, shown first so the page never waits for the big file.
    thumbUrl: httpsUrl(raw.thumb_url),
    videoUrl: httpsUrl(raw.video_url),
    similar: cards(raw.similar),
  };
}

/** Filter object (app) → query (API). Unknown or empty values are dropped. */
export function libraryQuery(filter = {}, offset = 0) {
  const query = {};
  const search = typeof filter.search === 'string' ? filter.search.trim().slice(0, 60) : '';
  if (search) query.q = search;
  if (filter.muscleGroup) query.muscle_group = filter.muscleGroup;
  if (filter.equipmentGroup) query.equipment_group = filter.equipmentGroup;
  if (filter.goal) query.goal = filter.goal;
  if (filter.favorites) query.favorites = 'true';
  if (Array.isArray(filter.ids)) {
    const ids = filter.ids.filter((id) => typeof id === 'string' && UUID.test(id)).slice(0, 30);
    if (ids.length) query.ids = ids.join(',');
  }
  if (offset > 0) query.offset = offset;
  return query;
}

export function loadLibraryHome() {
  return requestApiV1('/v1/training/library/home', {}, normalizeLibraryHome);
}

export function loadLibraryExercises(filter, offset = 0) {
  return requestApiV1('/v1/training/library/exercises', { query: libraryQuery(filter, offset) }, normalizeLibraryPage);
}

/** Exercises by id in the given order (e.g. "Zuletzt angesehen"). */
export async function loadLibraryExercisesByIds(ids) {
  const query = libraryQuery({ ids });
  if (!query.ids) return [];
  return (await requestApiV1('/v1/training/library/exercises', { query }, normalizeLibraryPage)).exercises;
}

export function loadLibraryExercise(exerciseId) {
  return requestApiV1(`/v1/training/library/exercises/${encodeURIComponent(exerciseId)}`, {}, normalizeLibraryDetail);
}

export function setLibraryFavorite(exerciseId, favorite) {
  return requestApiV1(
    `/v1/training/library/favorites/${encodeURIComponent(exerciseId)}`,
    { method: favorite ? 'PUT' : 'DELETE' },
    (payload) => payload?.is_favorite === true,
  );
}
