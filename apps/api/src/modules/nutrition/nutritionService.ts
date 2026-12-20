import type { AuthUser } from '../../auth/types.js';
import { config } from '../../config/index.js';
import { AppError, type AppErrorCode } from '../../errors/appError.js';
import {
  addDays,
  estimateTrainingKcal,
  nutrientsForAmount,
  scaleNutrients,
  suggestAdjustment,
  sumNutrients,
  weightChange,
  type Nutrients,
  type WeightPoint,
} from './nutritionCalc.js';
import {
  createNutritionRepository,
  type DayTotals,
  type EntryInsert,
  type EntryRecord,
  type FoodRecord,
  type NutritionRepository,
} from './nutritionRepository.js';
import {
  adjustmentApplySchema,
  adjustmentQuerySchema,
  analyticsQuerySchema,
  applyToDaySchema,
  barcodeSchema,
  copyDaySchema,
  customFoodSchema,
  dayLogUpdateSchema,
  dayQuerySchema,
  daySchema,
  entryCreateSchema,
  entryUpdateSchema,
  foodListQuerySchema,
  foodSearchQuerySchema,
  goalsInputSchema,
  historyQuerySchema,
  MAX_ENTRIES_PER_DAY,
  MAX_SAVED_DAYS,
  MEALS,
  photoAnalyzeSchema,
  planApplySchema,
  planItemCreateSchema,
  planWeekQuerySchema,
  recipeListQuerySchema,
  savedDayCreateSchema,
  savedDayUpdateSchema,
  waterAddSchema,
  type AnalyticsRange,
  type Meal,
} from './nutritionSchemas.js';
import { createOpenFoodFactsClient, type FoodDatabaseClient } from './openFoodFacts.js';
import { createPhotoAnalyzer, createPhotoAnthropicClient, type PhotoAnalyzer } from './photoAnalyzer.js';
import { z } from 'zod';

export type NutritionService = ReturnType<typeof createNutritionService>;

export type NutritionServiceDeps = {
  repository?: NutritionRepository;
  foodDatabase?: FoodDatabaseClient | null;
  photoAnalyzer?: PhotoAnalyzer | null;
  photoDailyLimit?: number;
  logger?: { warn: (object: unknown, message?: string) => void };
};

const idSchema = z.string().uuid();
const SEARCH_LIMIT = 30;
const LIST_LIMIT = 40;
/** Wenn lokal mindestens so viele Treffer da sind, wird Open Food Facts nicht gefragt. */
const LOCAL_RESULTS_ENOUGH = 8;

const RANGE_DAYS: Record<AnalyticsRange, number> = { week: 7, month: 30, quarter: 91, year: 365 };

function notFound(code: AppErrorCode, what: string): AppError {
  return new AppError(404, code, `${what} was not found.`);
}

function entryNutrients(entry: Pick<EntryRecord, 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g'>): Nutrients {
  return {
    kcal: entry.kcal,
    protein_g: entry.protein_g,
    carbs_g: entry.carbs_g,
    fat_g: entry.fat_g,
    fiber_g: entry.fiber_g,
  };
}

function mealSummaries(entries: EntryRecord[]) {
  return Object.fromEntries(MEALS.map((meal) => {
    const items = entries.filter((entry) => entry.meal === meal);
    return [meal, { ...sumNutrients(items.map(entryNutrients)), count: items.length }];
  })) as Record<Meal, Nutrients & { count: number }>;
}

function averages(days: DayTotals[]) {
  const logged = days.filter((day) => day.entry_count > 0);
  if (logged.length === 0) return null;
  const avg = (key: keyof Nutrients) => Math.round((logged.reduce((sum, day) => sum + day[key], 0) / logged.length) * 10) / 10;
  return {
    logged_days: logged.length,
    kcal: Math.round(avg('kcal')),
    protein_g: avg('protein_g'),
    carbs_g: avg('carbs_g'),
    fat_g: avg('fat_g'),
    fiber_g: avg('fiber_g'),
  };
}

function toWeightPoints(logs: { day: string; weight_kg: number | null }[]): WeightPoint[] {
  return logs
    .filter((log): log is { day: string; weight_kg: number } => log.weight_kg !== null)
    .map((log) => ({ day: log.day, weight_kg: log.weight_kg }));
}

function defaultFoodDatabase(): FoodDatabaseClient {
  return createOpenFoodFactsClient({ userAgent: config.NUTRITION_OFF_USER_AGENT });
}

function defaultPhotoAnalyzer(): PhotoAnalyzer | null {
  if (!config.NUTRITION_PHOTO_AI_ENABLED || !config.ANTHROPIC_API_KEY) return null;
  return createPhotoAnalyzer({
    client: createPhotoAnthropicClient(config.ANTHROPIC_API_KEY),
    model: config.NUTRITION_PHOTO_AI_MODEL,
  });
}

export function createNutritionService(deps: NutritionServiceDeps = {}) {
  const repository = deps.repository ?? createNutritionRepository();
  const foodDatabase = deps.foodDatabase === undefined ? defaultFoodDatabase() : deps.foodDatabase;
  const photoAnalyzer = deps.photoAnalyzer === undefined ? defaultPhotoAnalyzer() : deps.photoAnalyzer;
  const photoDailyLimit = deps.photoDailyLimit ?? config.NUTRITION_PHOTO_DAILY_LIMIT;
  const logger = deps.logger ?? { warn: () => undefined };

  async function withFavorites(userId: string, foods: FoodRecord[]) {
    const favorites = await repository.favoriteFoodIds(userId, foods.map((food) => food.id));
    return foods.map((food) => ({ ...food, is_favorite: favorites.has(food.id) }));
  }

  async function requireRoom(userId: string, day: string, adding: number) {
    const count = await repository.countEntries(userId, day);
    if (count + adding > MAX_ENTRIES_PER_DAY) {
      throw new AppError(409, 'NUTRITION_DAY_FULL', `A day can hold at most ${MAX_ENTRIES_PER_DAY} entries.`);
    }
  }

  async function buildEntry(userId: string, body: unknown): Promise<EntryInsert> {
    const input = entryCreateSchema.parse(body);
    if (input.kind === 'food') {
      const food = await repository.findFood(userId, input.food_id);
      if (!food) throw notFound('NUTRITION_FOOD_NOT_FOUND', 'Food');
      return {
        day: input.day,
        meal: input.meal,
        food_id: food.id,
        recipe_id: null,
        source: 'food',
        name: food.brand ? `${food.name} (${food.brand})`.slice(0, 160) : food.name,
        amount_g: Math.round(input.amount_g * 10) / 10,
        ...nutrientsForAmount(food, input.amount_g),
      };
    }
    if (input.kind === 'recipe') {
      const recipe = await repository.findRecipe(userId, input.recipe_id);
      if (!recipe) throw notFound('NUTRITION_RECIPE_NOT_FOUND', 'Recipe');
      return {
        day: input.day,
        meal: input.meal,
        food_id: null,
        recipe_id: recipe.id,
        source: 'recipe',
        name: input.servings === 1 ? recipe.title : `${recipe.title} (${input.servings} Portionen)`.slice(0, 160),
        amount_g: null,
        ...scaleNutrients({
          kcal: recipe.kcal, protein_g: recipe.protein_g, carbs_g: recipe.carbs_g, fat_g: recipe.fat_g, fiber_g: 0,
        }, input.servings),
      };
    }
    return {
      day: input.day,
      meal: input.meal,
      food_id: null,
      recipe_id: null,
      source: input.source,
      name: input.name,
      amount_g: input.amount_g ?? null,
      kcal: input.kcal,
      protein_g: input.protein_g,
      carbs_g: input.carbs_g,
      fat_g: input.fat_g,
      fiber_g: input.fiber_g,
    };
  }

  return {
    async getGoals(user: AuthUser) {
      return { goals: await repository.getGoals(user.id) };
    },

    async setGoals(user: AuthUser, body: unknown) {
      return { goals: await repository.upsertGoals(user.id, goalsInputSchema.parse(body)) };
    },

    /** Alles für die Übersicht eines Tages in einem Request. */
    async getDay(user: AuthUser, dayValue: unknown, query: unknown) {
      const day = daySchema.parse(dayValue);
      const { tz_offset: tzOffset } = dayQuerySchema.parse(query ?? {});
      const [goals, entries, logs, activities] = await Promise.all([
        repository.getGoals(user.id),
        repository.listEntries(user.id, day),
        repository.listDayLogs(user.id, addDays(day, -60), day),
        repository.trainingForDay(user.id, day, tzOffset),
      ]);
      const log = logs.find((item) => item.day === day) ?? { day, water_ml: 0, weight_kg: null, body_fat_pct: null };
      const points = toWeightPoints(logs);
      const latest = points.length > 0 ? points[points.length - 1] : null;
      const lastWeek = points.filter((point) => point.day >= addDays(day, -7));
      return {
        day,
        goals,
        entries,
        totals: sumNutrients(entries.map(entryNutrients)),
        meals: mealSummaries(entries),
        log,
        weight: {
          latest_kg: latest?.weight_kg ?? null,
          latest_day: latest?.day ?? null,
          change_7d_kg: weightChange(lastWeek),
        },
        training: {
          activities,
          extra_kcal: estimateTrainingKcal(activities, latest?.weight_kg ?? null),
        },
      };
    },

    async createEntry(user: AuthUser, body: unknown) {
      const entry = await buildEntry(user.id, body);
      await requireRoom(user.id, entry.day, 1);
      const [created] = await repository.insertEntries(user.id, [entry]);
      return { entry: created };
    },

    async updateEntry(user: AuthUser, idValue: unknown, body: unknown) {
      const entryId = idSchema.parse(idValue);
      const patch = entryUpdateSchema.parse(body);
      const existing = await repository.findEntry(user.id, entryId);
      if (!existing) throw notFound('NUTRITION_ENTRY_NOT_FOUND', 'Entry');

      // Neue Menge bei einem Lebensmittel-Eintrag: Nährwerte aus dem Lebensmittel neu rechnen,
      // bei anderen Einträgen proportional skalieren.
      let recalculated: Partial<Nutrients> = {};
      const hasExplicitNutrients = ['kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g'].some((key) => key in patch);
      if (patch.amount_g !== undefined && !hasExplicitNutrients) {
        const food = existing.food_id ? await repository.findFood(user.id, existing.food_id) : null;
        if (food) {
          recalculated = nutrientsForAmount(food, patch.amount_g);
        } else if (existing.amount_g) {
          recalculated = scaleNutrients(entryNutrients(existing), patch.amount_g / existing.amount_g);
        }
      }
      const updated = await repository.updateEntry(user.id, entryId, { ...patch, ...recalculated });
      if (!updated) throw notFound('NUTRITION_ENTRY_NOT_FOUND', 'Entry');
      return { entry: updated };
    },

    async deleteEntry(user: AuthUser, idValue: unknown) {
      const deleted = await repository.deleteEntry(user.id, idSchema.parse(idValue));
      if (!deleted) throw notFound('NUTRITION_ENTRY_NOT_FOUND', 'Entry');
    },

    async updateDayLog(user: AuthUser, dayValue: unknown, body: unknown) {
      const day = daySchema.parse(dayValue);
      return { log: await repository.upsertDayLog(user.id, day, dayLogUpdateSchema.parse(body)) };
    },

    async addWater(user: AuthUser, dayValue: unknown, body: unknown) {
      const day = daySchema.parse(dayValue);
      const { delta_ml: delta } = waterAddSchema.parse(body);
      return { log: await repository.addWater(user.id, day, delta) };
    },

    async history(user: AuthUser, query: unknown) {
      const { from, to } = historyQuerySchema.parse(query ?? {});
      const [days, logs] = await Promise.all([
        repository.dailyTotals(user.id, from, to),
        repository.listDayLogs(user.id, from, to),
      ]);
      return { from, to, days, logs, average: averages(days) };
    },

    /** Kopiert alle (oder die Einträge einer Mahlzeit) eines Tages auf einen anderen Tag. */
    async copyDay(user: AuthUser, dayValue: unknown, body: unknown) {
      const day = daySchema.parse(dayValue);
      const input = copyDaySchema.parse(body);
      const entries = (await repository.listEntries(user.id, day))
        .filter((entry) => !input.meal || entry.meal === input.meal);
      if (entries.length === 0) throw new AppError(409, 'NUTRITION_DAY_EMPTY', 'There is nothing to copy.');
      await requireRoom(user.id, input.target_day, entries.length);
      const created = await repository.insertEntries(user.id, entries.map((entry) => ({
        ...entry,
        day: input.target_day,
        source: 'copy' as const,
      })).map(({ id: _id, created_at: _created, ...rest }) => rest));
      return { entries: created };
    },

    async listSavedDays(user: AuthUser) {
      return { saved_days: await repository.listSavedDays(user.id) };
    },

    async createSavedDay(user: AuthUser, body: unknown) {
      const input = savedDayCreateSchema.parse(body);
      const entries = await repository.listEntries(user.id, input.day);
      if (entries.length === 0) throw new AppError(409, 'NUTRITION_DAY_EMPTY', 'The day has no entries.');
      if (await repository.countSavedDays(user.id) >= MAX_SAVED_DAYS) {
        throw new AppError(409, 'NUTRITION_SAVED_DAY_LIMIT', `At most ${MAX_SAVED_DAYS} saved days.`);
      }
      const totals = sumNutrients(entries.map(entryNutrients));
      const savedDay = await repository.insertSavedDay(user.id, {
        name: input.name,
        items: entries.map((entry) => ({
          meal: entry.meal,
          name: entry.name,
          amount_g: entry.amount_g,
          kcal: entry.kcal,
          protein_g: entry.protein_g,
          carbs_g: entry.carbs_g,
          fat_g: entry.fat_g,
          fiber_g: entry.fiber_g,
          food_id: entry.food_id,
          recipe_id: entry.recipe_id,
        })),
        kcal: Math.round(totals.kcal),
        protein_g: Math.round(totals.protein_g),
      });
      return { saved_day: savedDay };
    },

    async updateSavedDay(user: AuthUser, idValue: unknown, body: unknown) {
      const updated = await repository.updateSavedDay(user.id, idSchema.parse(idValue), savedDayUpdateSchema.parse(body));
      if (!updated) throw notFound('NUTRITION_SAVED_DAY_NOT_FOUND', 'Saved day');
      return { saved_day: updated };
    },

    async deleteSavedDay(user: AuthUser, idValue: unknown) {
      const deleted = await repository.deleteSavedDay(user.id, idSchema.parse(idValue));
      if (!deleted) throw notFound('NUTRITION_SAVED_DAY_NOT_FOUND', 'Saved day');
    },

    async applySavedDay(user: AuthUser, idValue: unknown, body: unknown) {
      const savedDay = await repository.findSavedDay(user.id, idSchema.parse(idValue));
      if (!savedDay) throw notFound('NUTRITION_SAVED_DAY_NOT_FOUND', 'Saved day');
      const { day } = applyToDaySchema.parse(body);
      await requireRoom(user.id, day, savedDay.items.length);
      // food_id/recipe_id nur übernehmen, wenn sie noch sichtbar sind (Snapshot kann veraltet sein).
      const created = await repository.insertEntries(user.id, await Promise.all(savedDay.items.map(async (item) => ({
        day,
        meal: item.meal,
        food_id: item.food_id && await repository.findFood(user.id, item.food_id) ? item.food_id : null,
        recipe_id: item.recipe_id && await repository.findRecipe(user.id, item.recipe_id) ? item.recipe_id : null,
        source: 'copy' as const,
        name: item.name,
        amount_g: item.amount_g,
        kcal: item.kcal,
        protein_g: item.protein_g,
        carbs_g: item.carbs_g,
        fat_g: item.fat_g,
        fiber_g: item.fiber_g ?? 0,
      }))));
      return { entries: created };
    },

    /** Suche: erst lokal (eigene, Grundliste, Cache), bei wenigen Treffern zusätzlich Open Food Facts. */
    async searchFoods(user: AuthUser, query: unknown) {
      const { q } = foodSearchQuerySchema.parse(query ?? {});
      let foods = await repository.searchFoods(user.id, q, SEARCH_LIMIT);
      let externalUnavailable = false;
      if (foods.length < LOCAL_RESULTS_ENOUGH && q.length >= 3 && foodDatabase) {
        try {
          const external = await foodDatabase.search(q);
          if (external.length > 0) {
            const cached = await repository.upsertOffFoods(external);
            const known = new Set(foods.map((food) => food.id));
            foods = [...foods, ...cached.filter((food) => !known.has(food.id))].slice(0, SEARCH_LIMIT);
          }
        } catch (error) {
          externalUnavailable = true;
          logger.warn({ err: error }, 'Open Food Facts search failed');
        }
      }
      return { foods: await withFavorites(user.id, foods), external_unavailable: externalUnavailable };
    },

    async listFoods(user: AuthUser, query: unknown) {
      const { list } = foodListQuerySchema.parse(query ?? {});
      const foods = list === 'recent'
        ? await repository.listRecentFoods(user.id, LIST_LIMIT)
        : list === 'frequent'
          ? await repository.listFrequentFoods(user.id, LIST_LIMIT)
          : await repository.listFavoriteFoods(user.id, LIST_LIMIT);
      return { foods: await withFavorites(user.id, foods) };
    },

    async getFood(user: AuthUser, idValue: unknown) {
      const food = await repository.findFood(user.id, idSchema.parse(idValue));
      if (!food) throw notFound('NUTRITION_FOOD_NOT_FOUND', 'Food');
      const [withFavorite] = await withFavorites(user.id, [food]);
      return { food: withFavorite };
    },

    async lookupBarcode(user: AuthUser, codeValue: unknown) {
      const barcode = barcodeSchema.parse(codeValue);
      const local = await repository.findFoodByBarcode(user.id, barcode);
      if (local) return { food: (await withFavorites(user.id, [local]))[0] };
      if (!foodDatabase) throw notFound('NUTRITION_FOOD_NOT_FOUND', 'Food');
      let external;
      try {
        external = await foodDatabase.lookupBarcode(barcode);
      } catch (error) {
        logger.warn({ err: error }, 'Open Food Facts barcode lookup failed');
        throw new AppError(503, 'NUTRITION_FOOD_DATABASE_UNAVAILABLE', 'The food database is not reachable right now.');
      }
      if (!external) throw notFound('NUTRITION_FOOD_NOT_FOUND', 'Food');
      const [cached] = await repository.upsertOffFoods([external]);
      return { food: (await withFavorites(user.id, [cached]))[0] };
    },

    async createCustomFood(user: AuthUser, body: unknown) {
      const food = await repository.insertCustomFood(user.id, customFoodSchema.parse(body));
      return { food: { ...food, is_favorite: false } };
    },

    async setFavorite(user: AuthUser, idValue: unknown, favorite: boolean) {
      const foodId = idSchema.parse(idValue);
      if (!await repository.findFood(user.id, foodId)) throw notFound('NUTRITION_FOOD_NOT_FOUND', 'Food');
      await repository.setFavorite(user.id, foodId, favorite);
      return { food_id: foodId, is_favorite: favorite };
    },

    async listRecipes(user: AuthUser, query: unknown) {
      return { recipes: await repository.listRecipes(user.id, recipeListQuerySchema.parse(query ?? {})) };
    },

    async getRecipe(user: AuthUser, idValue: unknown) {
      const recipe = await repository.findRecipe(user.id, idSchema.parse(idValue));
      if (!recipe) throw notFound('NUTRITION_RECIPE_NOT_FOUND', 'Recipe');
      return { recipe };
    },

    async setRecipeBookmark(user: AuthUser, idValue: unknown, bookmarked: boolean) {
      const recipeId = idSchema.parse(idValue);
      if (!await repository.findRecipe(user.id, recipeId)) throw notFound('NUTRITION_RECIPE_NOT_FOUND', 'Recipe');
      await repository.setRecipeBookmark(user.id, recipeId, bookmarked);
      return { recipe_id: recipeId, bookmarked };
    },

    async getPlanWeek(user: AuthUser, query: unknown) {
      const { week_start: weekStart } = planWeekQuerySchema.parse(query ?? {});
      const weekEnd = addDays(weekStart, 6);
      const items = await repository.listPlanItems(user.id, weekStart, weekEnd);
      const days = Array.from({ length: 7 }, (_, index) => {
        const day = addDays(weekStart, index);
        const dayItems = items.filter((item) => item.day === day);
        return {
          day,
          items: dayItems,
          totals: sumNutrients(dayItems.map((item) => ({ ...item, fiber_g: 0 }))),
        };
      });
      return { week_start: weekStart, week_end: weekEnd, days };
    },

    async createPlanItem(user: AuthUser, body: unknown) {
      const input = planItemCreateSchema.parse(body);
      if (await repository.countPlanItems(user.id, input.day) >= MAX_ENTRIES_PER_DAY) {
        throw new AppError(409, 'NUTRITION_DAY_FULL', `A day can hold at most ${MAX_ENTRIES_PER_DAY} planned meals.`);
      }
      if (input.kind === 'recipe') {
        const recipe = await repository.findRecipe(user.id, input.recipe_id);
        if (!recipe) throw notFound('NUTRITION_RECIPE_NOT_FOUND', 'Recipe');
        const scaled = scaleNutrients({
          kcal: recipe.kcal, protein_g: recipe.protein_g, carbs_g: recipe.carbs_g, fat_g: recipe.fat_g, fiber_g: 0,
        }, input.servings);
        const item = await repository.insertPlanItem(user.id, {
          day: input.day,
          meal: input.meal,
          recipe_id: recipe.id,
          name: recipe.title,
          servings: input.servings,
          kcal: scaled.kcal,
          protein_g: scaled.protein_g,
          carbs_g: scaled.carbs_g,
          fat_g: scaled.fat_g,
        });
        return { item };
      }
      const item = await repository.insertPlanItem(user.id, {
        day: input.day,
        meal: input.meal,
        recipe_id: null,
        name: input.name,
        servings: 1,
        kcal: input.kcal,
        protein_g: input.protein_g,
        carbs_g: input.carbs_g,
        fat_g: input.fat_g,
      });
      return { item };
    },

    async deletePlanItem(user: AuthUser, idValue: unknown) {
      const deleted = await repository.deletePlanItem(user.id, idSchema.parse(idValue));
      if (!deleted) throw notFound('NUTRITION_PLAN_ITEM_NOT_FOUND', 'Plan item');
    },

    /** Übernimmt den Plan eines Tages (oder einer Mahlzeit) ins Tagebuch. */
    async applyPlan(user: AuthUser, body: unknown) {
      const input = planApplySchema.parse(body);
      const items = (await repository.listPlanItems(user.id, input.day, input.day))
        .filter((item) => !input.meal || item.meal === input.meal);
      if (items.length === 0) throw new AppError(409, 'NUTRITION_DAY_EMPTY', 'Nothing is planned for this day.');
      await requireRoom(user.id, input.day, items.length);
      const created = await repository.insertEntries(user.id, items.map((item) => ({
        day: input.day,
        meal: item.meal,
        food_id: null,
        recipe_id: item.recipe_id,
        source: 'plan' as const,
        name: item.servings === 1 ? item.name : `${item.name} (${item.servings} Portionen)`.slice(0, 160),
        amount_g: null,
        kcal: item.kcal,
        protein_g: item.protein_g,
        carbs_g: item.carbs_g,
        fat_g: item.fat_g,
        fiber_g: 0,
      })));
      return { entries: created };
    },

    /** Einkaufsliste: Zutaten aller geplanten Rezepte der Woche, gleiche Zutaten zusammengefasst. */
    async getShoppingList(user: AuthUser, query: unknown) {
      const { week_start: weekStart } = planWeekQuerySchema.parse(query ?? {});
      const items = await repository.listPlanItems(user.id, weekStart, addDays(weekStart, 6));
      const grouped = new Map<string, { name: string; amounts: string[]; recipes: Set<string> }>();
      for (const item of items) {
        for (const ingredient of item.ingredients) {
          const key = ingredient.name.trim().toLowerCase();
          const entry = grouped.get(key) ?? { name: ingredient.name.trim(), amounts: [], recipes: new Set<string>() };
          const amount = item.servings === 1 ? ingredient.amount : `${ingredient.amount} × ${item.servings}`;
          entry.amounts.push(amount);
          entry.recipes.add(item.name);
          grouped.set(key, entry);
        }
      }
      return {
        week_start: weekStart,
        items: [...grouped.values()]
          .sort((a, b) => a.name.localeCompare(b.name, 'de'))
          .map((entry) => ({ name: entry.name, amounts: entry.amounts, recipes: [...entry.recipes] })),
      };
    },

    async analytics(user: AuthUser, query: unknown, tzQuery: unknown) {
      const { range, end_day: endDay } = analyticsQuerySchema.parse(query ?? {});
      const { tz_offset: tzOffset } = dayQuerySchema.parse(tzQuery ?? {});
      const length = RANGE_DAYS[range];
      const from = addDays(endDay, -(length - 1));
      const previousTo = addDays(from, -1);
      const previousFrom = addDays(previousTo, -(length - 1));
      const [goals, days, previousDays, logs, trainings, previousTrainings] = await Promise.all([
        repository.getGoals(user.id),
        repository.dailyTotals(user.id, from, endDay),
        repository.dailyTotals(user.id, previousFrom, previousTo),
        repository.listDayLogs(user.id, previousFrom, endDay),
        repository.trainingCount(user.id, from, endDay, tzOffset),
        repository.trainingCount(user.id, previousFrom, previousTo, tzOffset),
      ]);
      const currentLogs = logs.filter((log) => log.day >= from);
      const weights = toWeightPoints(currentLogs);
      const bodyFat = currentLogs.filter((log) => log.body_fat_pct !== null);
      const latestBodyFat = bodyFat.length > 0 ? bodyFat[bodyFat.length - 1] : null;
      const latestWeightKg = weights.length > 0 ? weights[weights.length - 1].weight_kg : null;
      return {
        range,
        from,
        to: endDay,
        goals,
        days,
        average: averages(days),
        previous_average: averages(previousDays),
        weights,
        weight_change_kg: weightChange(weights),
        body: latestBodyFat && latestWeightKg !== null
          ? {
            day: latestBodyFat.day,
            weight_kg: latestWeightKg,
            body_fat_pct: latestBodyFat.body_fat_pct,
            fat_mass_kg: Math.round(latestWeightKg * (latestBodyFat.body_fat_pct! / 100) * 10) / 10,
            lean_mass_kg: Math.round(latestWeightKg * (1 - latestBodyFat.body_fat_pct! / 100) * 10) / 10,
          }
          : null,
        trainings: { current: trainings, previous: previousTrainings },
      };
    },

    async getAdjustment(user: AuthUser, query: unknown, tzQuery: unknown) {
      const { today } = adjustmentQuerySchema.parse(query ?? {});
      const { tz_offset: tzOffset } = dayQuerySchema.parse(tzQuery ?? {});
      return { adjustment: await computeAdjustment(user.id, today, tzOffset) };
    },

    async applyAdjustment(user: AuthUser, body: unknown, tzQuery: unknown) {
      const input = adjustmentApplySchema.parse(body);
      const { tz_offset: tzOffset } = dayQuerySchema.parse(tzQuery ?? {});
      const adjustment = await computeAdjustment(user.id, input.today, tzOffset);
      if (adjustment.status !== 'ok' || adjustment.suggested_kcal !== input.expected_kcal) {
        throw new AppError(409, 'NUTRITION_ADJUSTMENT_CHANGED', 'The suggestion has changed. Please review it again.');
      }
      const goals = await repository.getGoals(user.id);
      if (!goals) throw new AppError(409, 'NUTRITION_GOALS_MISSING', 'Set your goals first.');
      const updated = await repository.upsertGoals(user.id, {
        ...goals,
        kcal: adjustment.suggested_kcal,
        protein_g: adjustment.macros.protein_g,
        carbs_g: adjustment.macros.carbs_g,
        fat_g: adjustment.macros.fat_g,
      });
      return { goals: updated };
    },

    async analyzePhoto(user: AuthUser, body: unknown, query: unknown) {
      if (!photoAnalyzer) {
        throw new AppError(503, 'NUTRITION_PHOTO_DISABLED', 'Photo recognition is not available right now.');
      }
      const input = photoAnalyzeSchema.parse(body);
      const { today } = adjustmentQuerySchema.parse(query ?? {});
      if (photoDailyLimit <= 0 || !await repository.consumePhotoQuota(user.id, today, photoDailyLimit)) {
        throw new AppError(429, 'NUTRITION_PHOTO_LIMIT', 'Daily photo limit reached.', { limit: photoDailyLimit });
      }
      try {
        return { estimate: await photoAnalyzer.analyze(input) };
      } catch (error) {
        logger.warn({ err: error }, 'Nutrition photo analysis failed');
        throw new AppError(502, 'NUTRITION_PHOTO_FAILED', 'The photo could not be analyzed.');
      }
    },
  };

  async function computeAdjustment(userId: string, today: string, tzOffset: number) {
    const [goals, logs, recent, previous] = await Promise.all([
      repository.getGoals(userId),
      repository.listDayLogs(userId, addDays(today, -27), today),
      repository.trainingCount(userId, addDays(today, -13), today, tzOffset),
      repository.trainingCount(userId, addDays(today, -27), addDays(today, -14), tzOffset),
    ]);
    return suggestAdjustment({
      goals,
      weights: toWeightPoints(logs),
      recentTrainings: recent,
      previousTrainings: previous,
    });
  }
}
