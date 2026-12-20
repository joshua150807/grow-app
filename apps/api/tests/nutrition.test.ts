import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import {
  estimateTrainingKcal,
  macrosForKcal,
  nutrientsForAmount,
  suggestAdjustment,
  weeklyWeightTrend,
} from '../src/modules/nutrition/nutritionCalc.js';
import type {
  EntryRecord,
  FoodRecord,
  GoalsRecord,
  NutritionRepository,
} from '../src/modules/nutrition/nutritionRepository.js';
import { createNutritionService } from '../src/modules/nutrition/nutritionService.js';
import { normalizeOffProduct } from '../src/modules/nutrition/openFoodFacts.js';
import { toPhotoEstimate } from '../src/modules/nutrition/photoAnalyzer.js';

const user = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const verify: AuthTokenVerifier = async (token) => (token === 'valid' ? user : null);
const auth = { authorization: 'Bearer valid' };
const FOOD_ID = '22222222-2222-4222-8222-222222222222';
const ENTRY_ID = '33333333-3333-4333-8333-333333333333';

const goals: GoalsRecord = {
  kcal: 2500, protein_g: 200, carbs_g: 250, fat_g: 78, fiber_g: 30, water_ml: 3000,
  goal_type: 'gain', adjust_mode: 'suggestion', updated_at: '2026-12-01T00:00:00.000Z',
};

const oats: FoodRecord = {
  id: FOOD_ID, source: 'grow', is_own: false, barcode: null, name: 'Haferflocken (roh)', brand: null,
  image_url: null, kcal_100g: 370, protein_100g: 13, carbs_100g: 58, fat_100g: 7, fiber_100g: 10,
  serving_g: 60, serving_label: '1 Portion',
};

const entry: EntryRecord = {
  id: ENTRY_ID, day: '2026-12-19', meal: 'breakfast', food_id: FOOD_ID, recipe_id: null, source: 'food',
  name: 'Haferflocken (roh)', amount_g: 100, kcal: 370, protein_g: 13, carbs_g: 58, fat_g: 7, fiber_g: 10,
  created_at: '2026-12-19T07:00:00.000Z',
};

function setup(overrides: Partial<NutritionRepository> = {}, deps: Record<string, unknown> = {}) {
  const repository = {
    getGoals: vi.fn(async () => goals),
    upsertGoals: vi.fn(async (_userId, input) => ({ ...goals, ...input })),
    listEntries: vi.fn(async () => [entry]),
    countEntries: vi.fn(async () => 1),
    insertEntries: vi.fn(async (_userId, rows) => rows.map((row: object, index: number) => ({
      ...row, id: `44444444-4444-4444-8444-44444444444${index}`, created_at: '2026-12-19T08:00:00.000Z',
    }))),
    findEntry: vi.fn(async () => entry),
    updateEntry: vi.fn(async (_userId, _id, patch) => ({ ...entry, ...patch })),
    deleteEntry: vi.fn(async () => true),
    getDayLog: vi.fn(async () => null),
    upsertDayLog: vi.fn(async (_userId, day, patch) => ({ day, water_ml: 0, weight_kg: null, body_fat_pct: null, ...patch })),
    addWater: vi.fn(async (_userId, day, delta) => ({ day, water_ml: Math.max(0, delta), weight_kg: null, body_fat_pct: null })),
    listDayLogs: vi.fn(async () => []),
    dailyTotals: vi.fn(async () => []),
    findFood: vi.fn(async () => oats),
    searchFoods: vi.fn(async () => [oats]),
    findFoodByBarcode: vi.fn(async () => null),
    upsertOffFoods: vi.fn(async (foods) => foods.map((food: object) => ({ ...oats, ...food, source: 'off' }))),
    insertCustomFood: vi.fn(async () => ({ ...oats, source: 'custom', is_own: true })),
    listRecentFoods: vi.fn(async () => [oats]),
    listFrequentFoods: vi.fn(async () => []),
    listFavoriteFoods: vi.fn(async () => []),
    favoriteFoodIds: vi.fn(async () => new Set<string>()),
    setFavorite: vi.fn(async () => undefined),
    listSavedDays: vi.fn(async () => []),
    countSavedDays: vi.fn(async () => 0),
    findSavedDay: vi.fn(async () => null),
    insertSavedDay: vi.fn(async (_userId, input) => ({ ...input, id: 'x', is_starred: false, created_at: '' })),
    updateSavedDay: vi.fn(async () => null),
    deleteSavedDay: vi.fn(async () => false),
    listRecipes: vi.fn(async () => []),
    findRecipe: vi.fn(async () => null),
    setRecipeBookmark: vi.fn(async () => undefined),
    listPlanItems: vi.fn(async () => []),
    insertPlanItem: vi.fn(async (_userId, item) => ({ ...item, id: 'p', image_url: null, ingredients: [] })),
    deletePlanItem: vi.fn(async () => true),
    countPlanItems: vi.fn(async () => 0),
    trainingForDay: vi.fn(async () => []),
    trainingCount: vi.fn(async () => 0),
    consumePhotoQuota: vi.fn(async () => true),
    ...overrides,
  } as NutritionRepository;
  const foodDatabase = { lookupBarcode: vi.fn(async () => null), search: vi.fn(async () => []) };
  const service = createNutritionService({
    repository, foodDatabase, photoAnalyzer: null, photoDailyLimit: 10, ...deps,
  });
  const app = buildApp({ authTokenVerifier: verify, nutritionService: service });
  return { app, repository, foodDatabase };
}

describe('nutrition calculations', () => {
  it('scales nutrients per 100 g to the eaten amount', () => {
    expect(nutrientsForAmount(oats, 60)).toEqual({ kcal: 222, protein_g: 7.8, carbs_g: 34.8, fat_g: 4.2, fiber_g: 6 });
  });

  it('computes a weekly weight trend only with enough data', () => {
    expect(weeklyWeightTrend([{ day: '2026-12-01', weight_kg: 90 }])).toBeNull();
    const points = [0, 7, 14].map((offset, index) => ({
      day: `2026-12-${String(1 + offset).padStart(2, '0')}`,
      weight_kg: 90 + index * 0.5,
    }));
    expect(weeklyWeightTrend(points)).toBe(0.5);
  });

  it('suggests more calories when gaining slower than targeted, capped at 300', () => {
    const flat = [1, 8, 15, 22].map((day) => ({ day: `2026-12-${String(day).padStart(2, '0')}`, weight_kg: 90 }));
    const result = suggestAdjustment({ goals, weights: flat, recentTrainings: 4, previousTrainings: 4 });
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    // 0 kg/Woche statt +0,25 → +275 kcal → auf 50 gerundet 300 (gedeckelt).
    expect(result.delta_kcal).toBe(300);
    expect(result.suggested_kcal).toBe(2800);
    expect(result.macros.protein_g).toBe(200);
  });

  it('asks for more weigh-ins before suggesting anything', () => {
    const result = suggestAdjustment({ goals, weights: [], recentTrainings: 0, previousTrainings: 0 });
    expect(result.status).toBe('not_enough_data');
    expect(suggestAdjustment({ goals: null, weights: [], recentTrainings: 0, previousTrainings: 0 }).status).toBe('no_goals');
  });

  it('keeps macros consistent with the calories', () => {
    const macros = macrosForKcal(2600, 200);
    expect(macros.protein_g * 4 + macros.carbs_g * 4 + macros.fat_g * 9).toBeGreaterThan(2580);
    expect(macros.protein_g * 4 + macros.carbs_g * 4 + macros.fat_g * 9).toBeLessThan(2620);
  });

  it('estimates training calories as a rough net extra', () => {
    expect(estimateTrainingKcal([
      { kind: 'session', name: 'Oberkörper', unit_type: 'strength', duration_seconds: 3600, distance_meters: null },
    ], 90)).toBe(360);
    expect(estimateTrainingKcal([
      { kind: 'run', name: 'Lauf', unit_type: 'run', duration_seconds: 1800, distance_meters: 5000 },
    ], 80)).toBe(400);
  });
});

describe('Open Food Facts normalisation', () => {
  it('keeps valid products and converts kJ to kcal', () => {
    const food = normalizeOffProduct({
      code: '4001234567893',
      product_name_de: 'Haferflocken',
      brands: 'Grow, Other',
      image_front_small_url: 'https://images.openfoodfacts.org/images/products/400/front.jpg',
      nutriments: { 'energy-kj_100g': 1590, proteins_100g: 13, carbohydrates_100g: '58,7', fat_100g: 7 },
    });
    expect(food).toMatchObject({ barcode: '4001234567893', name: 'Haferflocken', brand: 'Grow', kcal_100g: 380, carbs_100g: 58.7 });
  });

  it('drops products without calories, with broken numbers or foreign image hosts', () => {
    expect(normalizeOffProduct({ code: '4001234567893', product_name: 'X', nutriments: {} })).toBeNull();
    expect(normalizeOffProduct({
      code: '4001234567893', product_name: 'X',
      nutriments: { 'energy-kcal_100g': 100, proteins_100g: 80, carbohydrates_100g: 80, fat_100g: 0 },
    })).toBeNull();
    const food = normalizeOffProduct({
      code: '4001234567893', product_name: 'X', image_front_small_url: 'https://evil.example/x.jpg',
      nutriments: { 'energy-kcal_100g': 100 },
    });
    expect(food?.image_url).toBeNull();
  });
});

describe('photo estimate', () => {
  it('sums items and rejects non-food', () => {
    const estimate = toPhotoEstimate({
      is_food: true, dish_name: 'Hähnchen-Bowl', confidence: 'medium',
      items: [
        { name: 'Hähnchen', amount_g: 150, kcal: 240, protein_g: 45, carbs_g: 0, fat_g: 5 },
        { name: 'Quinoa', amount_g: 150, kcal: 180, protein_g: 6.6, carbs_g: 31.5, fat_g: 2.9 },
      ],
    });
    expect(estimate).toMatchObject({ recognized: true, total: { kcal: 420, protein_g: 51.6, carbs_g: 31.5, fat_g: 7.9 } });
    expect(toPhotoEstimate({ is_food: false, dish_name: '', confidence: 'low', items: [] }))
      .toEqual({ recognized: false, reason: 'NO_FOOD' });
    expect(() => toPhotoEstimate({ is_food: true, dish_name: 'x', confidence: 'low', items: [{ name: 'x', amount_g: -1 }] })).toThrow();
  });
});

describe('/v1/nutrition routes', () => {
  it('requires authentication', async () => {
    const { app, repository } = setup();
    const response = await app.inject({ method: 'GET', url: '/v1/nutrition/days/2026-12-19' });
    expect(response.statusCode).toBe(401);
    expect(repository.listEntries).not.toHaveBeenCalled();
    await app.close();
  });

  it('returns the day overview with totals per meal', async () => {
    const { app, repository } = setup();
    const response = await app.inject({ method: 'GET', url: '/v1/nutrition/days/2026-12-19?tz_offset=-60', headers: auth });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.totals.kcal).toBe(370);
    expect(body.meals.breakfast.count).toBe(1);
    expect(body.meals.dinner.kcal).toBe(0);
    expect(repository.trainingForDay).toHaveBeenCalledWith(user.id, '2026-12-19', -60);
    await app.close();
  });

  it('rejects invalid days', async () => {
    const { app } = setup();
    const response = await app.inject({ method: 'GET', url: '/v1/nutrition/days/2026-02-30', headers: auth });
    expect(response.statusCode).toBe(400);
    await app.close();
  });

  it('computes entry nutrients on the server from the food, not from the client', async () => {
    const { app, repository } = setup();
    const response = await app.inject({
      method: 'POST', url: '/v1/nutrition/entries', headers: auth,
      payload: { kind: 'food', day: '2026-12-19', meal: 'breakfast', food_id: FOOD_ID, amount_g: 50 },
    });
    expect(response.statusCode).toBe(201);
    expect(repository.findFood).toHaveBeenCalledWith(user.id, FOOD_ID);
    expect(repository.insertEntries).toHaveBeenCalledWith(user.id, [expect.objectContaining({ kcal: 185, protein_g: 6.5 })]);
    await app.close();
  });

  it('rejects client nutrient values on food entries', async () => {
    const { app } = setup();
    const response = await app.inject({
      method: 'POST', url: '/v1/nutrition/entries', headers: auth,
      payload: { kind: 'food', day: '2026-12-19', meal: 'breakfast', food_id: FOOD_ID, amount_g: 50, kcal: 1 },
    });
    expect(response.statusCode).toBe(400);
    await app.close();
  });

  it('returns 404 for foods the user cannot see', async () => {
    const { app } = setup({ findFood: vi.fn(async () => null) });
    const response = await app.inject({
      method: 'POST', url: '/v1/nutrition/entries', headers: auth,
      payload: { kind: 'food', day: '2026-12-19', meal: 'lunch', food_id: FOOD_ID, amount_g: 50 },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('NUTRITION_FOOD_NOT_FOUND');
    await app.close();
  });

  it('limits entries per day', async () => {
    const { app, repository } = setup({ countEntries: vi.fn(async () => 80) });
    const response = await app.inject({
      method: 'POST', url: '/v1/nutrition/entries', headers: auth,
      payload: { kind: 'manual', day: '2026-12-19', meal: 'snack', name: 'Apfel', kcal: 80, protein_g: 0, carbs_g: 19, fat_g: 0 },
    });
    expect(response.statusCode).toBe(409);
    expect(repository.insertEntries).not.toHaveBeenCalled();
    await app.close();
  });

  it('recalculates nutrients when the amount of a food entry changes', async () => {
    const { app, repository } = setup();
    const response = await app.inject({
      method: 'PATCH', url: `/v1/nutrition/entries/${ENTRY_ID}`, headers: auth, payload: { amount_g: 50 },
    });
    expect(response.statusCode).toBe(200);
    expect(repository.updateEntry).toHaveBeenCalledWith(user.id, ENTRY_ID, expect.objectContaining({ amount_g: 50, kcal: 185 }));
    await app.close();
  });

  it('deletes only own entries', async () => {
    const { app, repository } = setup({ deleteEntry: vi.fn(async () => false) });
    const response = await app.inject({ method: 'DELETE', url: `/v1/nutrition/entries/${ENTRY_ID}`, headers: auth });
    expect(response.statusCode).toBe(404);
    expect(repository.deleteEntry).toHaveBeenCalledWith(user.id, ENTRY_ID);
    await app.close();
  });

  it('validates goals', async () => {
    const { app } = setup();
    const bad = await app.inject({ method: 'PUT', url: '/v1/nutrition/goals', headers: auth, payload: { kcal: 100, protein_g: 0, carbs_g: 0, fat_g: 0 } });
    expect(bad.statusCode).toBe(400);
    const good = await app.inject({
      method: 'PUT', url: '/v1/nutrition/goals', headers: auth,
      payload: { kcal: 2500, protein_g: 200, carbs_g: 250, fat_g: 78 },
    });
    expect(good.statusCode).toBe(200);
    expect(good.json().goals).toMatchObject({ kcal: 2500, water_ml: 3000, goal_type: 'maintain' });
    await app.close();
  });

  it('asks Open Food Facts only when local results are few, and caches the hits', async () => {
    const { app, repository, foodDatabase } = setup();
    foodDatabase.search.mockResolvedValueOnce([{
      barcode: '4001234567893', name: 'Haferflocken zart', brand: 'X', image_url: null,
      kcal_100g: 372, protein_100g: 13.5, carbs_100g: 58, fat_100g: 7, fiber_100g: 10, serving_g: null,
    }] as never);
    const response = await app.inject({ method: 'GET', url: '/v1/nutrition/foods/search?q=hafer', headers: auth });
    expect(response.statusCode).toBe(200);
    expect(foodDatabase.search).toHaveBeenCalledWith('hafer');
    expect(repository.upsertOffFoods).toHaveBeenCalled();
    await app.close();
  });

  it('keeps local search results when Open Food Facts fails', async () => {
    const { app, foodDatabase } = setup();
    foodDatabase.search.mockRejectedValueOnce(new Error('down'));
    const response = await app.inject({ method: 'GET', url: '/v1/nutrition/foods/search?q=hafer', headers: auth });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ external_unavailable: true, foods: [{ id: FOOD_ID }] });
    await app.close();
  });

  it('returns 404 for unknown barcodes and 503 when the database is down', async () => {
    const { app, foodDatabase } = setup();
    const missing = await app.inject({ method: 'GET', url: '/v1/nutrition/foods/barcode/4001234567893', headers: auth });
    expect(missing.statusCode).toBe(404);
    foodDatabase.lookupBarcode.mockRejectedValueOnce(new Error('timeout'));
    const down = await app.inject({ method: 'GET', url: '/v1/nutrition/foods/barcode/4001234567893', headers: auth });
    expect(down.statusCode).toBe(503);
    const invalid = await app.inject({ method: 'GET', url: '/v1/nutrition/foods/barcode/abc', headers: auth });
    expect(invalid.statusCode).toBe(400);
    await app.close();
  });

  it('only applies a calorie adjustment that still matches what the user saw', async () => {
    const { app, repository } = setup();
    const response = await app.inject({
      method: 'POST', url: '/v1/nutrition/adjustment/apply', headers: auth,
      payload: { today: '2026-12-19', expected_kcal: 2650 },
    });
    expect(response.statusCode).toBe(409);
    expect(repository.upsertGoals).not.toHaveBeenCalled();
    await app.close();
  });

  it('reports photo recognition as unavailable without a configured model', async () => {
    const { app } = setup();
    const response = await app.inject({
      method: 'POST', url: '/v1/nutrition/photo/analyze?today=2026-12-19', headers: auth,
      payload: { media_type: 'image/jpeg', image_base64: 'A'.repeat(200) },
    });
    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe('NUTRITION_PHOTO_DISABLED');
    await app.close();
  });

  it('enforces the daily photo limit before calling the model', async () => {
    const analyze = vi.fn();
    const { app } = setup({ consumePhotoQuota: vi.fn(async () => false) }, { photoAnalyzer: { analyze } });
    const response = await app.inject({
      method: 'POST', url: '/v1/nutrition/photo/analyze?today=2026-12-19', headers: auth,
      payload: { media_type: 'image/jpeg', image_base64: 'A'.repeat(200) },
    });
    expect(response.statusCode).toBe(429);
    expect(analyze).not.toHaveBeenCalled();
    await app.close();
  });
});
