import { z } from 'zod';

/** Übungsbibliothek (training V2): groups shown in the library and the API contract. */

export const LIBRARY_PAGE_SIZE = 30;
export const LIBRARY_MAX_OFFSET = 1000;
export const LIBRARY_MAX_IDS = 30;
export const POPULAR_LIMIT = 10;
export const POPULAR_DAYS = 30;
/**
 * Media links stay identical for a whole day (and valid a day longer), so the app's image cache
 * hits instead of loading the same picture again with a new signature.
 */
export const MEDIA_URL_TTL_SECONDS = 24 * 3600;
export const MEDIA_URL_STABLE_SECONDS = 24 * 3600;

/** The seven muscle groups of the design and the fine muscles (main muscle) behind them. */
export const MUSCLE_GROUPS = {
  chest: { label: 'Brust', muscles: ['chest'] },
  back: { label: 'Rücken', muscles: ['lats', 'upper_back', 'lower_back', 'traps'] },
  legs: { label: 'Beine', muscles: ['quadriceps', 'hamstrings', 'calves', 'adductors', 'abductors', 'hip_flexors'] },
  shoulders: { label: 'Schultern', muscles: ['front_delts', 'side_delts', 'rear_delts'] },
  arms: { label: 'Arme', muscles: ['biceps', 'triceps', 'forearms'] },
  abs: { label: 'Bauch', muscles: ['abs', 'obliques'] },
  glutes: { label: 'Gesäß', muscles: ['glutes'] },
} as const;
export type MuscleGroup = keyof typeof MUSCLE_GROUPS;
export const MUSCLE_GROUP_KEYS = Object.keys(MUSCLE_GROUPS) as [MuscleGroup, ...MuscleGroup[]];

const WEIGHTS_AND_MACHINES = [
  'dumbbell', 'barbell', 'ez_bar', 'trap_bar', 'cable', 'machine', 'smith_machine', 'kettlebell', 'landmine',
  'treadmill', 'stationary_bike', 'rowing_machine', 'elliptical', 'stair_climber',
];

/**
 * Load types that mean "you move an external weight". Exercises of the Grow plan templates such as
 * "Schulterdrücken" have no fixed equipment (machine, dumbbells or barbell), so an empty equipment
 * list alone does not make an exercise a bodyweight exercise.
 */
export const WEIGHTED_LOAD_TYPES = ['total_weight', 'per_hand', 'per_side'];

/**
 * The six equipment groups of the design. An exercise can be in several groups (e.g. landmine press:
 * Langhantel and Sonstiges). `none` = the group is "no weights or machines needed" (and no weight
 * is tracked, see WEIGHTED_LOAD_TYPES).
 */
export const EQUIPMENT_GROUPS = {
  bodyweight: { label: 'Körpergewicht', any: null, none: WEIGHTS_AND_MACHINES },
  dumbbells: { label: 'Kurzhanteln', any: ['dumbbell'], none: null },
  barbell: { label: 'Langhantel', any: ['barbell', 'ez_bar', 'trap_bar'], none: null },
  cable: { label: 'Kabelzug', any: ['cable'], none: null },
  machines: { label: 'Maschinen', any: ['machine', 'smith_machine', 'treadmill', 'stationary_bike', 'rowing_machine', 'elliptical', 'stair_climber'], none: null },
  other: { label: 'Sonstiges', any: ['kettlebell', 'landmine', 'pull_up_bar', 'dip_bars', 'plyo_box'], none: null },
} as const;
export type EquipmentGroup = keyof typeof EQUIPMENT_GROUPS;
export const EQUIPMENT_GROUP_KEYS = Object.keys(EQUIPMENT_GROUPS) as [EquipmentGroup, ...EquipmentGroup[]];

export const LIBRARY_GOALS = {
  muscle_building: 'Muskelaufbau',
  strength: 'Kraft',
  mobility: 'Dehnung & Mobilität',
  rehab: 'Rehabilitation',
} as const;
export type LibraryGoal = keyof typeof LIBRARY_GOALS;
export const LIBRARY_GOAL_KEYS = Object.keys(LIBRARY_GOALS) as [LibraryGoal, ...LibraryGoal[]];

/** Shown when nobody trained in the last 30 days yet (fills up the popular list). */
export const POPULAR_FALLBACK = [
  'barbell_bench_press', 'barbell_back_squat', 'conventional_deadlift', 'pull_up', 'dumbbell_shoulder_press',
  'lat_pulldown', 'barbell_hip_thrust', 'dumbbell_biceps_curl', 'front_plank', 'leg_press',
];

const uuid = z.string().uuid();

export const libraryListQuerySchema = z.object({
  q: z.string().trim().min(1).max(60).optional(),
  muscle_group: z.enum(MUSCLE_GROUP_KEYS).optional(),
  equipment_group: z.enum(EQUIPMENT_GROUP_KEYS).optional(),
  goal: z.enum(LIBRARY_GOAL_KEYS).optional(),
  favorites: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  /** Comma-separated ids, e.g. "zuletzt angesehen" (kept on the device), in this order. */
  ids: z.string().max(LIBRARY_MAX_IDS * 37).transform((value, ctx) => {
    const list = [...new Set(value.split(',').map((item) => item.trim()).filter(Boolean))];
    if (list.length > LIBRARY_MAX_IDS || list.some((item) => !uuid.safeParse(item).success)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid ids.' });
      return z.NEVER;
    }
    return list;
  }).optional(),
  offset: z.coerce.number().int().min(0).max(LIBRARY_MAX_OFFSET).default(0),
}).strict();
export type LibraryListQuery = z.infer<typeof libraryListQuerySchema>;

export const libraryExerciseParamsSchema = z.object({ exerciseId: uuid }).strict();

export type LibraryExerciseCard = {
  id: string;
  name: string;
  category: string;
  main_muscle: string | null;
  muscle_group: MuscleGroup | null;
  equipment: string[];
  equipment_groups: EquipmentGroup[];
  goals: LibraryGoal[];
  difficulty: string | null;
  /** Small thumbnail (cards, lists); the full image is only on the detail. */
  image_url: string | null;
  has_video: boolean;
  is_favorite: boolean;
};

export type LibraryExerciseDetail = LibraryExerciseCard & {
  supporting_muscles: string[];
  load_type: string;
  is_home: boolean;
  is_gym: boolean;
  steps: string[];
  common_mistakes: string[];
  safety_notes: string | null;
  /** Full-size image on the detail; thumb_url is the card thumbnail (already cached in the app). */
  thumb_url: string | null;
  video_url: string | null;
  similar: LibraryExerciseCard[];
};

export function muscleGroupOf(mainMuscle: string | null): MuscleGroup | null {
  if (!mainMuscle) return null;
  return MUSCLE_GROUP_KEYS.find((key) => (MUSCLE_GROUPS[key].muscles as readonly string[]).includes(mainMuscle)) ?? null;
}

export function equipmentGroupsOf(equipment: string[], loadType: string | null = null): EquipmentGroup[] {
  return EQUIPMENT_GROUP_KEYS.filter((key) => {
    const group = EQUIPMENT_GROUPS[key];
    if (group.none) {
      return !equipment.some((item) => (group.none as readonly string[]).includes(item))
        && !(loadType !== null && WEIGHTED_LOAD_TYPES.includes(loadType));
    }
    return equipment.some((item) => (group.any as readonly string[]).includes(item));
  });
}

/** Text with one item per line (as stored) → list without empty lines. */
export function linesOf(value: string | null): string[] {
  return (value ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
}
