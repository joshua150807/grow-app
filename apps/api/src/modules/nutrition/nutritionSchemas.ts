import { z } from 'zod';

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export const GOAL_TYPES = ['gain', 'maintain', 'lose'] as const;
export const ADJUST_MODES = ['suggestion', 'manual'] as const;
export const RECIPE_TAGS = ['high_protein', 'quick', 'vegetarian'] as const;
export const ENTRY_SOURCES = ['manual', 'food', 'recipe', 'photo', 'plan', 'copy'] as const;
export const ANALYTICS_RANGES = ['week', 'month', 'quarter', 'year'] as const;
export const HISTORY_MAX_DAYS = 400;
export const MAX_SAVED_DAYS = 30;
export const MAX_ENTRIES_PER_DAY = 80;

export type Meal = typeof MEALS[number];
export type GoalType = typeof GOAL_TYPES[number];
export type AdjustMode = typeof ADJUST_MODES[number];
export type EntrySource = typeof ENTRY_SOURCES[number];
export type AnalyticsRange = typeof ANALYTICS_RANGES[number];

/** Lokaler Kalendertag (YYYY-MM-DD), echtes Datum zwischen 2020 und 2100. */
export const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime())
    && date.toISOString().slice(0, 10) === value
    && value >= '2020-01-01'
    && value <= '2100-12-31';
}, 'Invalid day.');

/** UTC-Offset des Geräts in Minuten (wie Date#getTimezoneOffset, also UTC − lokal). */
export const tzOffsetSchema = z.coerce.number().int().min(-14 * 60).max(14 * 60).default(0);

const grams = (max: number) => z.number().finite().min(0).max(max).transform((value) => Math.round(value * 10) / 10);
const trimmedName = z.string().trim().min(1).max(160);

export const goalsInputSchema = z.object({
  kcal: z.number().int().min(800).max(8000),
  protein_g: z.number().int().min(0).max(600),
  carbs_g: z.number().int().min(0).max(1200),
  fat_g: z.number().int().min(0).max(400),
  fiber_g: z.number().int().min(0).max(150).default(30),
  water_ml: z.number().int().min(0).max(10000).default(3000),
  goal_type: z.enum(GOAL_TYPES).default('maintain'),
  adjust_mode: z.enum(ADJUST_MODES).default('suggestion'),
}).strict();

export const nutrientsSchema = z.object({
  kcal: grams(10000),
  protein_g: grams(1000),
  carbs_g: grams(1000),
  fat_g: grams(1000),
  fiber_g: grams(1000).default(0),
});

/**
 * Neuer Tagebuch-Eintrag. Entweder aus einem Lebensmittel (food_id + amount_g, das Backend
 * rechnet die Nährwerte), aus einem Rezept (recipe_id + servings) oder mit eigenen Werten.
 */
export const entryCreateSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('food'),
    day: daySchema,
    meal: z.enum(MEALS),
    food_id: z.string().uuid(),
    amount_g: z.number().finite().min(1).max(5000),
  }).strict(),
  z.object({
    kind: z.literal('recipe'),
    day: daySchema,
    meal: z.enum(MEALS),
    recipe_id: z.string().uuid(),
    servings: z.number().finite().min(0.5).max(10).default(1),
  }).strict(),
  z.object({
    kind: z.literal('manual'),
    day: daySchema,
    meal: z.enum(MEALS),
    name: trimmedName,
    amount_g: z.number().finite().min(1).max(5000).nullable().optional(),
    // 'photo' = Werte stammen aus der KI-Schätzung und wurden vom Nutzer bestätigt.
    source: z.enum(['manual', 'photo']).default('manual'),
  }).merge(nutrientsSchema).strict(),
]);

export const entryUpdateSchema = z.object({
  meal: z.enum(MEALS).optional(),
  amount_g: z.number().finite().min(1).max(5000).optional(),
  name: trimmedName.optional(),
  kcal: grams(10000).optional(),
  protein_g: grams(1000).optional(),
  carbs_g: grams(1000).optional(),
  fat_g: grams(1000).optional(),
  fiber_g: grams(1000).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'Nothing to update.');

export const dayLogUpdateSchema = z.object({
  water_ml: z.number().int().min(0).max(20000).optional(),
  weight_kg: z.number().finite().min(25).max(400).nullable().optional(),
  body_fat_pct: z.number().finite().min(2).max(70).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'Nothing to update.');

export const waterAddSchema = z.object({
  delta_ml: z.number().int().min(-5000).max(5000).refine((value) => value !== 0),
}).strict();

export const dayQuerySchema = z.object({ tz_offset: tzOffsetSchema }).strict();

export const historyQuerySchema = z.object({
  from: daySchema,
  to: daySchema,
}).strict().superRefine((value, context) => {
  const span = (Date.parse(value.to) - Date.parse(value.from)) / 86_400_000;
  if (span < 0 || span > HISTORY_MAX_DAYS) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid range.', path: ['to'] });
  }
});

export const copyDaySchema = z.object({
  target_day: daySchema,
  meal: z.enum(MEALS).optional(),
}).strict();

export const savedDayCreateSchema = z.object({
  name: z.string().trim().min(1).max(60),
  day: daySchema,
}).strict();

export const savedDayUpdateSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  is_starred: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'Nothing to update.');

export const applyToDaySchema = z.object({ day: daySchema }).strict();

export const foodSearchQuerySchema = z.object({
  q: z.string().trim().min(2).max(80),
}).strict();

export const foodListQuerySchema = z.object({
  list: z.enum(['recent', 'favorites', 'frequent']),
}).strict();

export const barcodeSchema = z.string().regex(/^[0-9]{6,14}$/);

export const customFoodSchema = z.object({
  name: z.string().trim().min(1).max(160),
  brand: z.string().trim().max(120).nullable().optional(),
  barcode: barcodeSchema.nullable().optional(),
  kcal_100g: z.number().finite().min(0).max(950),
  protein_100g: z.number().finite().min(0).max(100),
  carbs_100g: z.number().finite().min(0).max(100),
  fat_100g: z.number().finite().min(0).max(100),
  fiber_100g: z.number().finite().min(0).max(100).nullable().optional(),
  serving_g: z.number().finite().min(1).max(5000).nullable().optional(),
}).strict();

export const recipeListQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  tag: z.enum(RECIPE_TAGS).optional(),
  meal: z.enum(MEALS).optional(),
  bookmarked: z.enum(['true', 'false']).optional().transform((value) => value === 'true'),
  // Protein-Coach: Rezepte nach Nähe zum offenen Restprotein sortieren.
  protein_target: z.coerce.number().int().min(1).max(500).optional(),
}).strict();

export const planWeekQuerySchema = z.object({ week_start: daySchema }).strict();

export const planItemCreateSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('recipe'),
    day: daySchema,
    meal: z.enum(MEALS),
    recipe_id: z.string().uuid(),
    servings: z.number().finite().min(0.5).max(10).default(1),
  }).strict(),
  z.object({
    kind: z.literal('manual'),
    day: daySchema,
    meal: z.enum(MEALS),
    name: trimmedName,
    kcal: grams(10000),
    protein_g: grams(1000),
    carbs_g: grams(1000),
    fat_g: grams(1000),
  }).strict(),
]);

export const planApplySchema = z.object({
  day: daySchema,
  meal: z.enum(MEALS).optional(),
}).strict();

export const analyticsQuerySchema = z.object({
  range: z.enum(ANALYTICS_RANGES).default('week'),
  end_day: daySchema,
}).strict();

export const adjustmentQuerySchema = z.object({ today: daySchema }).strict();

export const adjustmentApplySchema = z.object({
  today: daySchema,
  // Der Vorschlag, den der Nutzer gesehen hat. Das Backend rechnet neu und übernimmt nur, wenn
  // er noch gilt – so wird nie ein anderer Wert gespeichert als der angezeigte.
  expected_kcal: z.number().int().min(800).max(8000),
}).strict();

export const PHOTO_MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** Base64 eines Fotos, das die App vorher auf ~1024 px verkleinert. 2 MB Base64 ≈ 1,5 MB Bild. */
export const MAX_PHOTO_BASE64_LENGTH = 2_000_000;

export const photoAnalyzeSchema = z.object({
  media_type: z.enum(PHOTO_MEDIA_TYPES),
  image_base64: z.string().min(100).max(MAX_PHOTO_BASE64_LENGTH).regex(/^[A-Za-z0-9+/]+={0,2}$/),
}).strict();

export type GoalsInput = z.infer<typeof goalsInputSchema>;
export type EntryCreateInput = z.infer<typeof entryCreateSchema>;
export type EntryUpdateInput = z.infer<typeof entryUpdateSchema>;
export type DayLogUpdateInput = z.infer<typeof dayLogUpdateSchema>;
export type CustomFoodInput = z.infer<typeof customFoodSchema>;
export type RecipeListQuery = z.infer<typeof recipeListQuerySchema>;
export type PlanItemCreateInput = z.infer<typeof planItemCreateSchema>;
export type PhotoAnalyzeInput = z.infer<typeof photoAnalyzeSchema>;
