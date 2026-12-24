import { config } from '../../config/index.js';
import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import { getConfiguredMediaStorage, type MediaStorage } from '../media/r2Storage.js';
import { thumbKeyFor } from './exerciseMedia.js';
import { createExerciseLibraryRepository, type ExerciseLibraryRepository, type LibraryRow } from './exerciseLibraryRepository.js';
import {
  EQUIPMENT_GROUPS,
  EQUIPMENT_GROUP_KEYS,
  LIBRARY_GOALS,
  LIBRARY_GOAL_KEYS,
  LIBRARY_PAGE_SIZE,
  MEDIA_URL_STABLE_SECONDS,
  MEDIA_URL_TTL_SECONDS,
  MUSCLE_GROUPS,
  MUSCLE_GROUP_KEYS,
  POPULAR_FALLBACK,
  POPULAR_LIMIT,
  equipmentGroupsOf,
  libraryExerciseParamsSchema,
  libraryListQuerySchema,
  linesOf,
  muscleGroupOf,
  type EquipmentGroup,
  type LibraryExerciseCard,
  type LibraryExerciseDetail,
  type LibraryGoal,
  type MuscleGroup,
} from './exerciseLibrarySchemas.js';

export type ExerciseLibraryHome = {
  muscle_groups: Array<{ key: MuscleGroup; label: string; count: number }>;
  equipment_groups: Array<{ key: EquipmentGroup; label: string; count: number }>;
  goals: Array<{ key: LibraryGoal; label: string; count: number }>;
  popular: LibraryExerciseCard[];
  favorite_count: number;
};

export type ExerciseLibraryService = {
  home(user: AuthUser): Promise<ExerciseLibraryHome>;
  list(user: AuthUser, query: unknown): Promise<{ exercises: LibraryExerciseCard[]; next_offset: number | null }>;
  detail(user: AuthUser, params: unknown): Promise<{ exercise: LibraryExerciseDetail }>;
  setFavorite(user: AuthUser, params: unknown, favorite: boolean): Promise<{ exercise_id: string; is_favorite: boolean }>;
};

export type ExerciseLibraryServiceDeps = {
  repository?: ExerciseLibraryRepository;
  storage?: MediaStorage | null;
  now?: () => number;
  warn?: (context: Record<string, unknown>, message: string) => void;
};

/** Group counts barely change (only via migrations), so they are cached for a while. */
const FACTS_CACHE_MS = 10 * 60_000;
const POPULAR_CACHE_MS = 10 * 60_000;

function parse<T>(schema: { safeParse(value: unknown): { success: true; data: T } | { success: false } }, value: unknown, message: string): T {
  const result = schema.safeParse(value ?? {});
  if (!result.success) throw new AppError(400, 'VALIDATION_ERROR', message);
  return result.data;
}

const knownGoals = (goals: string[] | null) => (goals ?? []).filter((goal): goal is LibraryGoal => goal in LIBRARY_GOALS);

export function createExerciseLibraryService(deps: ExerciseLibraryServiceDeps = {}): ExerciseLibraryService {
  const repository = deps.repository ?? createExerciseLibraryRepository();
  const storage = deps.storage === undefined ? getConfiguredMediaStorage(config) : deps.storage;
  const now = deps.now ?? Date.now;
  const warn = deps.warn ?? (() => undefined);
  let factsCache: { value: Omit<ExerciseLibraryHome, 'popular' | 'favorite_count'>; expiresAt: number } | null = null;
  let popularCache: { ids: string[]; expiresAt: number } | null = null;

  async function sign(key: string | null): Promise<string | null> {
    if (!key || !storage) return null;
    try {
      return await storage.createReadUrl(key, MEDIA_URL_TTL_SECONDS, { stableSeconds: MEDIA_URL_STABLE_SECONDS });
    } catch (error) {
      // A missing image must not break the library; the app shows the placeholder.
      warn({ key, err: error }, 'exercise library: signing media failed');
      return null;
    }
  }

  async function toCard(row: LibraryRow): Promise<LibraryExerciseCard> {
    const equipment = row.equipment ?? [];
    return {
      id: row.id,
      name: row.name,
      category: row.category,
      main_muscle: row.main_muscle,
      muscle_group: muscleGroupOf(row.main_muscle),
      equipment,
      equipment_groups: equipmentGroupsOf(equipment, row.load_type),
      goals: knownGoals(row.goals),
      difficulty: row.difficulty,
      image_url: await sign(thumbKeyFor(row.image_key) ?? row.image_key),
      has_video: Boolean(row.video_key),
      is_favorite: Boolean(row.is_favorite),
    };
  }

  async function facts() {
    if (factsCache && factsCache.expiresAt > now()) return factsCache.value;
    const rows = await repository.catalogFacts();
    const muscle = new Map<MuscleGroup, number>();
    const equipment = new Map<EquipmentGroup, number>();
    const goals = new Map<LibraryGoal, number>();
    for (const row of rows) {
      const group = muscleGroupOf(row.main_muscle);
      if (group) muscle.set(group, (muscle.get(group) ?? 0) + 1);
      for (const key of equipmentGroupsOf(row.equipment ?? [], row.load_type ?? null)) equipment.set(key, (equipment.get(key) ?? 0) + 1);
      for (const goal of knownGoals(row.goals)) goals.set(goal, (goals.get(goal) ?? 0) + 1);
    }
    const value = {
      muscle_groups: MUSCLE_GROUP_KEYS.map((key) => ({ key, label: MUSCLE_GROUPS[key].label, count: muscle.get(key) ?? 0 })),
      equipment_groups: EQUIPMENT_GROUP_KEYS.map((key) => ({ key, label: EQUIPMENT_GROUPS[key].label, count: equipment.get(key) ?? 0 })),
      goals: LIBRARY_GOAL_KEYS.map((key) => ({ key, label: LIBRARY_GOALS[key], count: goals.get(key) ?? 0 })),
    };
    factsCache = { value, expiresAt: now() + FACTS_CACHE_MS };
    return value;
  }

  /** Most trained in the last 30 days, filled up with a curated list. */
  async function popular(userId: string): Promise<LibraryRow[]> {
    if (popularCache && popularCache.expiresAt > now()) {
      if (!popularCache.ids.length) return [];
      return (await repository.list(userId, { ids: popularCache.ids, offset: 0 })).rows;
    }
    let used: LibraryRow[] = [];
    try {
      used = await repository.popular(userId, POPULAR_LIMIT);
    } catch (error) {
      // Usage is a nice-to-have; the curated list still works.
      warn({ err: error }, 'exercise library: popular usage query failed');
    }
    const rows = [...used];
    if (rows.length < POPULAR_LIMIT) {
      const seen = new Set(rows.map((row) => row.id));
      for (const row of await repository.bySystemKeys(userId, POPULAR_FALLBACK)) {
        if (rows.length >= POPULAR_LIMIT) break;
        if (!seen.has(row.id)) rows.push(row);
      }
    }
    popularCache = { ids: rows.map((row) => row.id), expiresAt: now() + POPULAR_CACHE_MS };
    return rows;
  }

  return {
    async home(user) {
      const [groupFacts, popularRows, favoriteCount] = await Promise.all([
        facts(),
        popular(user.id),
        repository.favoriteCount(user.id),
      ]);
      return {
        ...groupFacts,
        popular: await Promise.all(popularRows.map(toCard)),
        favorite_count: favoriteCount,
      };
    },

    async list(user, rawQuery) {
      const query = parse(libraryListQuerySchema, rawQuery, 'Invalid exercise library query.');
      const { rows, hasMore } = await repository.list(user.id, query);
      return {
        exercises: await Promise.all(rows.map(toCard)),
        next_offset: hasMore && !query.ids ? query.offset + LIBRARY_PAGE_SIZE : null,
      };
    },

    async detail(user, rawParams) {
      const { exerciseId } = parse(libraryExerciseParamsSchema, rawParams, 'Invalid exercise id.');
      const row = await repository.find(user.id, exerciseId);
      if (!row) throw new AppError(404, 'TRAINING_EXERCISE_NOT_FOUND', 'Exercise not found.');
      const group = muscleGroupOf(row.main_muscle);
      const similarMuscles = group ? [...MUSCLE_GROUPS[group].muscles] : [];
      const [card, imageUrl, videoUrl, similarRows] = await Promise.all([
        toCard(row),
        sign(row.image_key),
        sign(row.video_key),
        repository.similar(user.id, row, similarMuscles),
      ]);
      return {
        exercise: {
          ...card,
          supporting_muscles: row.supporting_muscles ?? [],
          load_type: row.load_type,
          is_home: Boolean(row.is_home),
          is_gym: Boolean(row.is_gym),
          steps: linesOf(row.execution_instructions),
          common_mistakes: linesOf(row.common_mistakes),
          safety_notes: row.safety_notes?.trim() || null,
          image_url: imageUrl,
          thumb_url: card.image_url,
          video_url: videoUrl,
          similar: await Promise.all(similarRows.map(toCard)),
        },
      };
    },

    async setFavorite(user, rawParams, favorite) {
      const { exerciseId } = parse(libraryExerciseParamsSchema, rawParams, 'Invalid exercise id.');
      if (favorite) {
        const found = await repository.addFavorite(user.id, exerciseId);
        if (!found) throw new AppError(404, 'TRAINING_EXERCISE_NOT_FOUND', 'Exercise not found.');
      } else {
        await repository.removeFavorite(user.id, exerciseId);
      }
      return { exercise_id: exerciseId, is_favorite: favorite };
    },
  };
}
