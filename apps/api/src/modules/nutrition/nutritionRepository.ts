import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import type {
  AdjustMode,
  CustomFoodInput,
  EntrySource,
  GoalsInput,
  GoalType,
  Meal,
  RecipeListQuery,
} from './nutritionSchemas.js';

export type GoalsRecord = {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  water_ml: number;
  goal_type: GoalType;
  adjust_mode: AdjustMode;
  updated_at: string;
};

export type FoodSource = 'grow' | 'off' | 'custom';

export type FoodRecord = {
  id: string;
  source: FoodSource;
  is_own: boolean;
  barcode: string | null;
  name: string;
  brand: string | null;
  image_url: string | null;
  kcal_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
  fiber_100g: number | null;
  serving_g: number | null;
  serving_label: string | null;
};

/** Lebensmittel aus Open Food Facts, normalisiert für den Cache. */
export type OffFoodInput = {
  barcode: string;
  name: string;
  brand: string | null;
  image_url: string | null;
  kcal_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
  fiber_100g: number | null;
  serving_g: number | null;
};

export type EntryRecord = {
  id: string;
  day: string;
  meal: Meal;
  food_id: string | null;
  recipe_id: string | null;
  source: EntrySource;
  name: string;
  amount_g: number | null;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  created_at: string;
};

export type EntryInsert = Omit<EntryRecord, 'id' | 'created_at'>;

export type EntryPatch = Partial<Pick<EntryRecord, 'meal' | 'amount_g' | 'name' | 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g'>>;

export type DayLogRecord = {
  day: string;
  water_ml: number;
  weight_kg: number | null;
  body_fat_pct: number | null;
};

export type DayTotals = {
  day: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  entry_count: number;
};

export type SavedDayItem = Pick<EntryRecord, 'meal' | 'name' | 'amount_g' | 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g' | 'food_id' | 'recipe_id'>;

export type SavedDayRecord = {
  id: string;
  name: string;
  items: SavedDayItem[];
  kcal: number;
  protein_g: number;
  is_starred: boolean;
  created_at: string;
};

export type RecipeIngredient = { name: string; amount: string };

export type RecipeRecord = {
  id: string;
  slug: string;
  title: string;
  description: string;
  image_url: string | null;
  minutes: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  tags: string[];
  meal_types: string[];
  ingredients: RecipeIngredient[];
  steps: string[];
  bookmarked: boolean;
};

export type PlanItemRecord = {
  id: string;
  day: string;
  meal: Meal;
  recipe_id: string | null;
  name: string;
  servings: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  image_url: string | null;
  ingredients: RecipeIngredient[];
};

export type PlanItemInsert = Omit<PlanItemRecord, 'id' | 'image_url' | 'ingredients'>;

export type TrainingActivity = {
  kind: 'session' | 'run';
  name: string;
  unit_type: string;
  duration_seconds: number;
  distance_meters: number | null;
};

export type NutritionRepository = {
  getGoals(userId: string): Promise<GoalsRecord | null>;
  upsertGoals(userId: string, goals: GoalsInput): Promise<GoalsRecord>;

  listEntries(userId: string, day: string): Promise<EntryRecord[]>;
  countEntries(userId: string, day: string): Promise<number>;
  insertEntries(userId: string, entries: EntryInsert[]): Promise<EntryRecord[]>;
  findEntry(userId: string, entryId: string): Promise<EntryRecord | null>;
  updateEntry(userId: string, entryId: string, patch: EntryPatch): Promise<EntryRecord | null>;
  deleteEntry(userId: string, entryId: string): Promise<boolean>;

  getDayLog(userId: string, day: string): Promise<DayLogRecord | null>;
  upsertDayLog(userId: string, day: string, patch: Partial<Omit<DayLogRecord, 'day'>>): Promise<DayLogRecord>;
  addWater(userId: string, day: string, deltaMl: number): Promise<DayLogRecord>;
  listDayLogs(userId: string, from: string, to: string): Promise<DayLogRecord[]>;
  dailyTotals(userId: string, from: string, to: string): Promise<DayTotals[]>;

  findFood(userId: string, foodId: string): Promise<FoodRecord | null>;
  searchFoods(userId: string, query: string, limit: number): Promise<FoodRecord[]>;
  findFoodByBarcode(userId: string, barcode: string): Promise<FoodRecord | null>;
  upsertOffFoods(foods: OffFoodInput[]): Promise<FoodRecord[]>;
  insertCustomFood(userId: string, food: CustomFoodInput): Promise<FoodRecord>;
  listRecentFoods(userId: string, limit: number): Promise<FoodRecord[]>;
  listFrequentFoods(userId: string, limit: number): Promise<FoodRecord[]>;
  listFavoriteFoods(userId: string, limit: number): Promise<FoodRecord[]>;
  favoriteFoodIds(userId: string, foodIds: string[]): Promise<Set<string>>;
  setFavorite(userId: string, foodId: string, favorite: boolean): Promise<void>;

  listSavedDays(userId: string): Promise<SavedDayRecord[]>;
  countSavedDays(userId: string): Promise<number>;
  findSavedDay(userId: string, savedDayId: string): Promise<SavedDayRecord | null>;
  insertSavedDay(userId: string, input: Omit<SavedDayRecord, 'id' | 'created_at' | 'is_starred'>): Promise<SavedDayRecord>;
  updateSavedDay(userId: string, savedDayId: string, patch: { name?: string; is_starred?: boolean }): Promise<SavedDayRecord | null>;
  deleteSavedDay(userId: string, savedDayId: string): Promise<boolean>;

  listRecipes(userId: string, query: RecipeListQuery): Promise<RecipeRecord[]>;
  findRecipe(userId: string, recipeId: string): Promise<RecipeRecord | null>;
  setRecipeBookmark(userId: string, recipeId: string, bookmarked: boolean): Promise<void>;

  listPlanItems(userId: string, from: string, to: string): Promise<PlanItemRecord[]>;
  insertPlanItem(userId: string, item: PlanItemInsert): Promise<PlanItemRecord>;
  deletePlanItem(userId: string, itemId: string): Promise<boolean>;
  countPlanItems(userId: string, day: string): Promise<number>;

  trainingForDay(userId: string, day: string, tzOffsetMinutes: number): Promise<TrainingActivity[]>;
  trainingCount(userId: string, from: string, to: string, tzOffsetMinutes: number): Promise<number>;

  /** Zählt einen Foto-Aufruf hoch. false = Tageslimit erreicht (nichts gezählt). */
  consumePhotoQuota(userId: string, day: string, limit: number): Promise<boolean>;
};

type Queryable = Pick<pg.Pool, 'query'>;

function num(value: unknown): number {
  return Number(value ?? 0);
}

function numOrNull(value: unknown): number | null {
  return value === null || value === undefined ? null : Number(value);
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function dayText(value: unknown): string {
  if (value instanceof Date) {
    // pg liefert date als lokale Mitternacht: Bestandteile lokal lesen.
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(value).slice(0, 10);
}

function iso(value: unknown): string {
  return new Date(value as string | Date).toISOString();
}

function mapGoals(row: Record<string, unknown>): GoalsRecord {
  return {
    kcal: num(row.kcal),
    protein_g: num(row.protein_g),
    carbs_g: num(row.carbs_g),
    fat_g: num(row.fat_g),
    fiber_g: num(row.fiber_g),
    water_ml: num(row.water_ml),
    goal_type: String(row.goal_type) as GoalType,
    adjust_mode: String(row.adjust_mode) as AdjustMode,
    updated_at: iso(row.updated_at),
  };
}

export function mapFood(row: Record<string, unknown>, userId: string): FoodRecord {
  return {
    id: String(row.id),
    source: String(row.source) as FoodSource,
    is_own: row.owner_id !== null && row.owner_id !== undefined && String(row.owner_id) === userId,
    barcode: text(row.barcode),
    name: String(row.name),
    brand: text(row.brand),
    image_url: text(row.image_url),
    kcal_100g: num(row.kcal_100g),
    protein_100g: num(row.protein_100g),
    carbs_100g: num(row.carbs_100g),
    fat_100g: num(row.fat_100g),
    fiber_100g: numOrNull(row.fiber_100g),
    serving_g: numOrNull(row.serving_g),
    serving_label: text(row.serving_label),
  };
}

function mapEntry(row: Record<string, unknown>): EntryRecord {
  return {
    id: String(row.id),
    day: dayText(row.day),
    meal: String(row.meal) as Meal,
    food_id: text(row.food_id),
    recipe_id: text(row.recipe_id),
    source: String(row.source) as EntrySource,
    name: String(row.name),
    amount_g: numOrNull(row.amount_g),
    kcal: num(row.kcal),
    protein_g: num(row.protein_g),
    carbs_g: num(row.carbs_g),
    fat_g: num(row.fat_g),
    fiber_g: num(row.fiber_g),
    created_at: iso(row.created_at),
  };
}

function mapDayLog(row: Record<string, unknown>): DayLogRecord {
  return {
    day: dayText(row.day),
    water_ml: num(row.water_ml),
    weight_kg: numOrNull(row.weight_kg),
    body_fat_pct: numOrNull(row.body_fat_pct),
  };
}

function mapSavedDay(row: Record<string, unknown>): SavedDayRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    items: (Array.isArray(row.items) ? row.items : []) as SavedDayItem[],
    kcal: num(row.kcal),
    protein_g: num(row.protein_g),
    is_starred: row.is_starred === true,
    created_at: iso(row.created_at),
  };
}

function mapRecipe(row: Record<string, unknown>): RecipeRecord {
  return {
    id: String(row.id),
    slug: String(row.slug),
    title: String(row.title),
    description: String(row.description ?? ''),
    image_url: text(row.image_url),
    minutes: num(row.minutes),
    kcal: num(row.kcal),
    protein_g: num(row.protein_g),
    carbs_g: num(row.carbs_g),
    fat_g: num(row.fat_g),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    meal_types: Array.isArray(row.meal_types) ? row.meal_types.map(String) : [],
    ingredients: (Array.isArray(row.ingredients) ? row.ingredients : []) as RecipeIngredient[],
    steps: (Array.isArray(row.steps) ? row.steps : []).map(String),
    bookmarked: row.bookmarked === true,
  };
}

function mapPlanItem(row: Record<string, unknown>): PlanItemRecord {
  return {
    id: String(row.id),
    day: dayText(row.day),
    meal: String(row.meal) as Meal,
    recipe_id: text(row.recipe_id),
    name: String(row.name),
    servings: num(row.servings),
    kcal: num(row.kcal),
    protein_g: num(row.protein_g),
    carbs_g: num(row.carbs_g),
    fat_g: num(row.fat_g),
    image_url: text(row.image_url),
    ingredients: (Array.isArray(row.ingredients) ? row.ingredients : []) as RecipeIngredient[],
  };
}

const foodColumns = `
  food.id, food.owner_id, food.source, food.barcode, food.name, food.brand, food.image_url,
  food.kcal_100g, food.protein_100g, food.carbs_100g, food.fat_100g, food.fiber_100g,
  food.serving_g, food.serving_label`;

/** Sichtbar sind öffentliche Lebensmittel und die eigenen. */
const visibleFood = '(food.owner_id is null or food.owner_id = $1)';

const entryColumns = `id, day, meal, food_id, recipe_id, source, name, amount_g, kcal, protein_g,
  carbs_g, fat_g, fiber_g, created_at`;

const recipeColumns = (userParam: string) => `
  recipe.id, recipe.slug, recipe.title, recipe.description, recipe.image_url, recipe.minutes,
  recipe.kcal, recipe.protein_g, recipe.carbs_g, recipe.fat_g, recipe.tags, recipe.meal_types,
  recipe.ingredients, recipe.steps,
  exists (
    select 1 from public.nutrition_recipe_bookmarks as bookmark
    where bookmark.recipe_id = recipe.id and bookmark.user_id = ${userParam}
  ) as bookmarked`;

/** Escape für LIKE-Muster: Nutzertext darf keine Wildcards einschleusen. */
function likePattern(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}

export function createNutritionRepository(db: Queryable = getPgPool()): NutritionRepository {
  return {
    async getGoals(userId) {
      const result = await db.query('select * from public.nutrition_goals where user_id = $1', [userId]);
      return result.rows[0] ? mapGoals(result.rows[0]) : null;
    },

    async upsertGoals(userId, goals) {
      const result = await db.query(
        `insert into public.nutrition_goals
           (user_id, kcal, protein_g, carbs_g, fat_g, fiber_g, water_ml, goal_type, adjust_mode)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         on conflict (user_id) do update set
           kcal = excluded.kcal, protein_g = excluded.protein_g, carbs_g = excluded.carbs_g,
           fat_g = excluded.fat_g, fiber_g = excluded.fiber_g, water_ml = excluded.water_ml,
           goal_type = excluded.goal_type, adjust_mode = excluded.adjust_mode, updated_at = now()
         returning *`,
        [userId, goals.kcal, goals.protein_g, goals.carbs_g, goals.fat_g, goals.fiber_g,
          goals.water_ml, goals.goal_type, goals.adjust_mode],
      );
      return mapGoals(result.rows[0]);
    },

    async listEntries(userId, day) {
      const result = await db.query(
        `select ${entryColumns} from public.nutrition_entries
         where user_id = $1 and day = $2::date
         order by created_at, id`,
        [userId, day],
      );
      return result.rows.map(mapEntry);
    },

    async countEntries(userId, day) {
      const result = await db.query(
        'select count(*)::int as count from public.nutrition_entries where user_id = $1 and day = $2::date',
        [userId, day],
      );
      return num(result.rows[0]?.count);
    },

    async insertEntries(userId, entries) {
      if (entries.length === 0) return [];
      const result = await db.query(
        `insert into public.nutrition_entries
           (user_id, day, meal, food_id, recipe_id, source, name, amount_g, kcal, protein_g, carbs_g, fat_g, fiber_g)
         select $1::uuid, e.day, e.meal, e.food_id, e.recipe_id, e.source, e.name, e.amount_g,
                e.kcal, e.protein_g, e.carbs_g, e.fat_g, e.fiber_g
         from jsonb_to_recordset($2::jsonb) as e(
           day date, meal text, food_id uuid, recipe_id uuid, source text, name text, amount_g numeric,
           kcal numeric, protein_g numeric, carbs_g numeric, fat_g numeric, fiber_g numeric
         )
         returning ${entryColumns}`,
        [userId, JSON.stringify(entries)],
      );
      return result.rows.map(mapEntry);
    },

    async findEntry(userId, entryId) {
      const result = await db.query(
        `select ${entryColumns} from public.nutrition_entries where user_id = $1 and id = $2::uuid`,
        [userId, entryId],
      );
      return result.rows[0] ? mapEntry(result.rows[0]) : null;
    },

    async updateEntry(userId, entryId, patch) {
      const allowed = ['meal', 'amount_g', 'name', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g'] as const;
      const sets: string[] = [];
      const params: unknown[] = [userId, entryId];
      for (const key of allowed) {
        if (patch[key] !== undefined) {
          params.push(patch[key]);
          sets.push(`${key} = $${params.length}`);
        }
      }
      if (sets.length === 0) return this.findEntry(userId, entryId);
      const result = await db.query(
        `update public.nutrition_entries set ${sets.join(', ')}
         where user_id = $1 and id = $2::uuid
         returning ${entryColumns}`,
        params,
      );
      return result.rows[0] ? mapEntry(result.rows[0]) : null;
    },

    async deleteEntry(userId, entryId) {
      const result = await db.query(
        'delete from public.nutrition_entries where user_id = $1 and id = $2::uuid',
        [userId, entryId],
      );
      return (result.rowCount ?? 0) > 0;
    },

    async getDayLog(userId, day) {
      const result = await db.query(
        'select day, water_ml, weight_kg, body_fat_pct from public.nutrition_day_logs where user_id = $1 and day = $2::date',
        [userId, day],
      );
      return result.rows[0] ? mapDayLog(result.rows[0]) : null;
    },

    async upsertDayLog(userId, day, patch) {
      // Nur übergebene Felder ändern; null löscht einen Wert (z. B. Gewicht entfernen).
      const result = await db.query(
        `insert into public.nutrition_day_logs (user_id, day, water_ml, weight_kg, body_fat_pct)
         values ($1, $2::date, coalesce($3::int, 0), $4::numeric, $5::numeric)
         on conflict (user_id, day) do update set
           water_ml = case when $6 then excluded.water_ml else nutrition_day_logs.water_ml end,
           weight_kg = case when $7 then excluded.weight_kg else nutrition_day_logs.weight_kg end,
           body_fat_pct = case when $8 then excluded.body_fat_pct else nutrition_day_logs.body_fat_pct end,
           updated_at = now()
         returning day, water_ml, weight_kg, body_fat_pct`,
        [
          userId, day,
          patch.water_ml ?? null, patch.weight_kg ?? null, patch.body_fat_pct ?? null,
          patch.water_ml !== undefined, patch.weight_kg !== undefined, patch.body_fat_pct !== undefined,
        ],
      );
      return mapDayLog(result.rows[0]);
    },

    async addWater(userId, day, deltaMl) {
      const result = await db.query(
        `insert into public.nutrition_day_logs (user_id, day, water_ml)
         values ($1, $2::date, greatest(0, least(20000, $3::int)))
         on conflict (user_id, day) do update set
           water_ml = greatest(0, least(20000, nutrition_day_logs.water_ml + $3::int)),
           updated_at = now()
         returning day, water_ml, weight_kg, body_fat_pct`,
        [userId, day, deltaMl],
      );
      return mapDayLog(result.rows[0]);
    },

    async listDayLogs(userId, from, to) {
      const result = await db.query(
        `select day, water_ml, weight_kg, body_fat_pct from public.nutrition_day_logs
         where user_id = $1 and day between $2::date and $3::date
         order by day`,
        [userId, from, to],
      );
      return result.rows.map(mapDayLog);
    },

    async dailyTotals(userId, from, to) {
      const result = await db.query(
        `select day, sum(kcal) as kcal, sum(protein_g) as protein_g, sum(carbs_g) as carbs_g,
                sum(fat_g) as fat_g, sum(fiber_g) as fiber_g, count(*)::int as entry_count
         from public.nutrition_entries
         where user_id = $1 and day between $2::date and $3::date
         group by day
         order by day`,
        [userId, from, to],
      );
      return result.rows.map((row: Record<string, unknown>) => ({
        day: dayText(row.day),
        kcal: Math.round(num(row.kcal)),
        protein_g: Math.round(num(row.protein_g) * 10) / 10,
        carbs_g: Math.round(num(row.carbs_g) * 10) / 10,
        fat_g: Math.round(num(row.fat_g) * 10) / 10,
        fiber_g: Math.round(num(row.fiber_g) * 10) / 10,
        entry_count: num(row.entry_count),
      }));
    },

    async findFood(userId, foodId) {
      const result = await db.query(
        `select ${foodColumns} from public.nutrition_foods as food
         where food.id = $2::uuid and ${visibleFood}`,
        [userId, foodId],
      );
      return result.rows[0] ? mapFood(result.rows[0], userId) : null;
    },

    async searchFoods(userId, query, limit) {
      const pattern = likePattern(query.toLowerCase());
      // Eigene zuerst, dann Grow-Grundliste, dann OFF-Cache; Wortanfang vor Treffer mittendrin.
      const result = await db.query(
        `select ${foodColumns} from public.nutrition_foods as food
         where ${visibleFood}
           and (lower(food.name) like '%' || $2 || '%' escape '\\'
                or lower(coalesce(food.brand, '')) like '%' || $2 || '%' escape '\\')
         order by
           (food.owner_id is not null) desc,
           (lower(food.name) like $2 || '%' escape '\\') desc,
           case food.source when 'grow' then 0 when 'custom' then 0 else 1 end,
           char_length(food.name),
           food.name
         limit $3`,
        [userId, pattern, limit],
      );
      return result.rows.map((row: Record<string, unknown>) => mapFood(row, userId));
    },

    async findFoodByBarcode(userId, barcode) {
      const result = await db.query(
        `select ${foodColumns} from public.nutrition_foods as food
         where food.barcode = $2 and ${visibleFood}
         order by (food.owner_id is not null) desc, food.updated_at desc
         limit 1`,
        [userId, barcode],
      );
      return result.rows[0] ? mapFood(result.rows[0], userId) : null;
    },

    async upsertOffFoods(foods) {
      if (foods.length === 0) return [];
      const result = await db.query(
        `insert into public.nutrition_foods as food
           (source, barcode, name, brand, image_url, kcal_100g, protein_100g, carbs_100g, fat_100g, fiber_100g, serving_g)
         select 'off', f.barcode, f.name, f.brand, f.image_url, f.kcal_100g, f.protein_100g,
                f.carbs_100g, f.fat_100g, f.fiber_100g, f.serving_g
         from jsonb_to_recordset($1::jsonb) as f(
           barcode text, name text, brand text, image_url text, kcal_100g numeric, protein_100g numeric,
           carbs_100g numeric, fat_100g numeric, fiber_100g numeric, serving_g numeric
         )
         on conflict (barcode) where source = 'off' do update set
           name = excluded.name, brand = excluded.brand, image_url = excluded.image_url,
           kcal_100g = excluded.kcal_100g, protein_100g = excluded.protein_100g,
           carbs_100g = excluded.carbs_100g, fat_100g = excluded.fat_100g,
           fiber_100g = excluded.fiber_100g, serving_g = excluded.serving_g, updated_at = now()
         returning ${foodColumns}`,
        [JSON.stringify(foods)],
      );
      return result.rows.map((row: Record<string, unknown>) => mapFood(row, ''));
    },

    async insertCustomFood(userId, food) {
      const result = await db.query(
        `insert into public.nutrition_foods as food
           (owner_id, source, barcode, name, brand, kcal_100g, protein_100g, carbs_100g, fat_100g, fiber_100g, serving_g)
         values ($1, 'custom', $2, $3, $4, $5, $6, $7, $8, $9, $10)
         returning ${foodColumns}`,
        [userId, food.barcode ?? null, food.name, food.brand ?? null, food.kcal_100g, food.protein_100g,
          food.carbs_100g, food.fat_100g, food.fiber_100g ?? null, food.serving_g ?? null],
      );
      return mapFood(result.rows[0], userId);
    },

    async listRecentFoods(userId, limit) {
      const result = await db.query(
        `select ${foodColumns} from public.nutrition_foods as food
         join (
           select food_id, max(created_at) as last_used
           from public.nutrition_entries
           where user_id = $1 and food_id is not null
           group by food_id
         ) as used on used.food_id = food.id
         where ${visibleFood}
         order by used.last_used desc
         limit $2`,
        [userId, limit],
      );
      return result.rows.map((row: Record<string, unknown>) => mapFood(row, userId));
    },

    async listFrequentFoods(userId, limit) {
      const result = await db.query(
        `select ${foodColumns} from public.nutrition_foods as food
         join (
           select food_id, count(*) as uses
           from public.nutrition_entries
           where user_id = $1 and food_id is not null and created_at > now() - interval '90 days'
           group by food_id
         ) as used on used.food_id = food.id
         where ${visibleFood}
         order by used.uses desc, food.name
         limit $2`,
        [userId, limit],
      );
      return result.rows.map((row: Record<string, unknown>) => mapFood(row, userId));
    },

    async listFavoriteFoods(userId, limit) {
      const result = await db.query(
        `select ${foodColumns} from public.nutrition_foods as food
         join public.nutrition_favorites as favorite on favorite.food_id = food.id and favorite.user_id = $1
         where ${visibleFood}
         order by favorite.created_at desc
         limit $2`,
        [userId, limit],
      );
      return result.rows.map((row: Record<string, unknown>) => mapFood(row, userId));
    },

    async favoriteFoodIds(userId, foodIds) {
      if (foodIds.length === 0) return new Set();
      const result = await db.query(
        'select food_id from public.nutrition_favorites where user_id = $1 and food_id = any($2::uuid[])',
        [userId, foodIds],
      );
      return new Set(result.rows.map((row: Record<string, unknown>) => String(row.food_id)));
    },

    async setFavorite(userId, foodId, favorite) {
      if (favorite) {
        await db.query(
          `insert into public.nutrition_favorites (user_id, food_id) values ($1, $2::uuid)
           on conflict do nothing`,
          [userId, foodId],
        );
      } else {
        await db.query('delete from public.nutrition_favorites where user_id = $1 and food_id = $2::uuid', [userId, foodId]);
      }
    },

    async listSavedDays(userId) {
      const result = await db.query(
        `select id, name, items, kcal, protein_g, is_starred, created_at from public.nutrition_saved_days
         where user_id = $1 order by is_starred desc, created_at desc`,
        [userId],
      );
      return result.rows.map(mapSavedDay);
    },

    async countSavedDays(userId) {
      const result = await db.query(
        'select count(*)::int as count from public.nutrition_saved_days where user_id = $1',
        [userId],
      );
      return num(result.rows[0]?.count);
    },

    async findSavedDay(userId, savedDayId) {
      const result = await db.query(
        `select id, name, items, kcal, protein_g, is_starred, created_at from public.nutrition_saved_days
         where user_id = $1 and id = $2::uuid`,
        [userId, savedDayId],
      );
      return result.rows[0] ? mapSavedDay(result.rows[0]) : null;
    },

    async insertSavedDay(userId, input) {
      const result = await db.query(
        `insert into public.nutrition_saved_days (user_id, name, items, kcal, protein_g)
         values ($1, $2, $3::jsonb, $4, $5)
         returning id, name, items, kcal, protein_g, is_starred, created_at`,
        [userId, input.name, JSON.stringify(input.items), input.kcal, input.protein_g],
      );
      return mapSavedDay(result.rows[0]);
    },

    async updateSavedDay(userId, savedDayId, patch) {
      const result = await db.query(
        `update public.nutrition_saved_days set
           name = coalesce($3, name),
           is_starred = coalesce($4, is_starred)
         where user_id = $1 and id = $2::uuid
         returning id, name, items, kcal, protein_g, is_starred, created_at`,
        [userId, savedDayId, patch.name ?? null, patch.is_starred ?? null],
      );
      return result.rows[0] ? mapSavedDay(result.rows[0]) : null;
    },

    async deleteSavedDay(userId, savedDayId) {
      const result = await db.query(
        'delete from public.nutrition_saved_days where user_id = $1 and id = $2::uuid',
        [userId, savedDayId],
      );
      return (result.rowCount ?? 0) > 0;
    },

    async listRecipes(userId, query) {
      const params: unknown[] = [userId];
      const where = ['recipe.is_active'];
      if (query.q) {
        params.push(likePattern(query.q.toLowerCase()));
        where.push(`lower(recipe.title) like '%' || $${params.length} || '%' escape '\\'`);
      }
      if (query.tag) {
        params.push(query.tag);
        where.push(`$${params.length} = any(recipe.tags)`);
      }
      if (query.meal) {
        params.push(query.meal);
        where.push(`$${params.length} = any(recipe.meal_types)`);
      }
      if (query.bookmarked) {
        where.push(`exists (select 1 from public.nutrition_recipe_bookmarks as b
                            where b.recipe_id = recipe.id and b.user_id = $1)`);
      }
      let order = 'recipe.sort_position, recipe.title';
      if (query.protein_target) {
        params.push(query.protein_target);
        order = `abs(recipe.protein_g - $${params.length}), recipe.kcal`;
      }
      const result = await db.query(
        `select ${recipeColumns('$1')} from public.nutrition_recipes as recipe
         where ${where.join(' and ')}
         order by ${order}
         limit 100`,
        params,
      );
      return result.rows.map(mapRecipe);
    },

    async findRecipe(userId, recipeId) {
      const result = await db.query(
        `select ${recipeColumns('$1')} from public.nutrition_recipes as recipe
         where recipe.id = $2::uuid and recipe.is_active`,
        [userId, recipeId],
      );
      return result.rows[0] ? mapRecipe(result.rows[0]) : null;
    },

    async setRecipeBookmark(userId, recipeId, bookmarked) {
      if (bookmarked) {
        await db.query(
          `insert into public.nutrition_recipe_bookmarks (user_id, recipe_id) values ($1, $2::uuid)
           on conflict do nothing`,
          [userId, recipeId],
        );
      } else {
        await db.query(
          'delete from public.nutrition_recipe_bookmarks where user_id = $1 and recipe_id = $2::uuid',
          [userId, recipeId],
        );
      }
    },

    async listPlanItems(userId, from, to) {
      const result = await db.query(
        `select item.id, item.day, item.meal, item.recipe_id, item.name, item.servings, item.kcal,
                item.protein_g, item.carbs_g, item.fat_g, recipe.image_url, recipe.ingredients
         from public.nutrition_plan_items as item
         left join public.nutrition_recipes as recipe on recipe.id = item.recipe_id
         where item.user_id = $1 and item.day between $2::date and $3::date
         order by item.day, item.created_at, item.id`,
        [userId, from, to],
      );
      return result.rows.map(mapPlanItem);
    },

    async insertPlanItem(userId, item) {
      const result = await db.query(
        `with inserted as (
           insert into public.nutrition_plan_items
             (user_id, day, meal, recipe_id, name, servings, kcal, protein_g, carbs_g, fat_g)
           values ($1, $2::date, $3, $4::uuid, $5, $6, $7, $8, $9, $10)
           returning *
         )
         select inserted.id, inserted.day, inserted.meal, inserted.recipe_id, inserted.name,
                inserted.servings, inserted.kcal, inserted.protein_g, inserted.carbs_g, inserted.fat_g,
                recipe.image_url, recipe.ingredients
         from inserted
         left join public.nutrition_recipes as recipe on recipe.id = inserted.recipe_id`,
        [userId, item.day, item.meal, item.recipe_id, item.name, item.servings, item.kcal,
          item.protein_g, item.carbs_g, item.fat_g],
      );
      return mapPlanItem(result.rows[0]);
    },

    async deletePlanItem(userId, itemId) {
      const result = await db.query(
        'delete from public.nutrition_plan_items where user_id = $1 and id = $2::uuid',
        [userId, itemId],
      );
      return (result.rowCount ?? 0) > 0;
    },

    async countPlanItems(userId, day) {
      const result = await db.query(
        'select count(*)::int as count from public.nutrition_plan_items where user_id = $1 and day = $2::date',
        [userId, day],
      );
      return num(result.rows[0]?.count);
    },

    async trainingForDay(userId, day, tzOffsetMinutes) {
      // Lokaler Tag des Nutzers als UTC-Fenster: lokale Mitternacht + Offset (getTimezoneOffset).
      const result = await db.query(
        `with bounds as (
           select ($2::date::timestamp + make_interval(mins => $3::int)) at time zone 'UTC' as start_at
         )
         select 'session' as kind, session.unit_name as name, session.unit_type,
                greatest(0, extract(epoch from (session.ended_at - session.started_at))::int
                  - session.paused_duration_seconds) as duration_seconds,
                null::numeric as distance_meters
         from public.training_sessions_v2 as session, bounds
         where session.user_id = $1
           and session.status = 'completed'
           and session.unit_type <> 'rest'
           and session.started_at >= bounds.start_at
           and session.started_at < bounds.start_at + interval '1 day'
           -- Läufe zählen über run_activities, damit nichts doppelt kommt.
           and not exists (select 1 from public.run_activities as run where run.training_session_v2_id = session.id)
         union all
         select 'run', 'Lauf', 'run', run.duration_seconds, run.distance_meters
         from public.run_activities as run, bounds
         where run.user_id = $1
           and run.started_at >= bounds.start_at
           and run.started_at < bounds.start_at + interval '1 day'`,
        [userId, day, tzOffsetMinutes],
      );
      return result.rows.map((row: Record<string, unknown>) => ({
        kind: row.kind === 'run' ? 'run' : 'session',
        name: String(row.name),
        unit_type: String(row.unit_type),
        duration_seconds: num(row.duration_seconds),
        distance_meters: numOrNull(row.distance_meters),
      }));
    },

    async trainingCount(userId, from, to, tzOffsetMinutes) {
      const result = await db.query(
        `with bounds as (
           select ($2::date::timestamp + make_interval(mins => $4::int)) at time zone 'UTC' as start_at,
                  ($3::date::timestamp + interval '1 day' + make_interval(mins => $4::int)) at time zone 'UTC' as end_at
         )
         select count(*)::int as count
         from public.training_sessions_v2 as session, bounds
         where session.user_id = $1
           and session.status = 'completed'
           and session.unit_type <> 'rest'
           and session.started_at >= bounds.start_at
           and session.started_at < bounds.end_at`,
        [userId, from, to, tzOffsetMinutes],
      );
      return num(result.rows[0]?.count);
    },

    async consumePhotoQuota(userId, day, limit) {
      const result = await db.query(
        `insert into public.nutrition_ai_usage (user_id, day, photo_count)
         values ($1, $2::date, 1)
         on conflict (user_id, day) do update set photo_count = nutrition_ai_usage.photo_count + 1
         where nutrition_ai_usage.photo_count < $3
         returning photo_count`,
        [userId, day, limit],
      );
      return (result.rowCount ?? 0) > 0 && limit > 0;
    },
  };
}
