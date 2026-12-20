import type { FastifyPluginAsync } from 'fastify';
import { createNutritionService, type NutritionService } from '../../modules/nutrition/nutritionService.js';
import { MAX_PHOTO_BASE64_LENGTH } from '../../modules/nutrition/nutritionSchemas.js';

export type NutritionRoutesOptions = {
  nutritionService?: NutritionService;
};

type IdParams = { id: string };
type DayParams = { day: string };

/**
 * Ernährungs-Tool (docs/nutrition/nutrition-tool-plan.md). Alle Daten gehören dem angemeldeten
 * Nutzer; jede Abfrage im Repository ist an user_id gebunden.
 */
export const nutritionRoutes: FastifyPluginAsync<NutritionRoutesOptions> = async (app, options) => {
  let runtimeService: NutritionService | null = null;
  const getService = () => options.nutritionService ?? (runtimeService ??= createNutritionService({
    logger: app.log,
  }));

  const write = (name: string, max = 120) => [
    app.requireAuth,
    app.rateLimit({ name: `nutrition.${name}`, max, windowMs: 60_000 }),
  ];

  app.get('/nutrition/goals', { preHandler: [app.requireAuth] }, async (request) =>
    getService().getGoals(request.auth.user!));

  app.put('/nutrition/goals', { preHandler: write('goals', 30) }, async (request) =>
    getService().setGoals(request.auth.user!, request.body));

  app.get('/nutrition/days/:day', { preHandler: [app.requireAuth] }, async (request) =>
    getService().getDay(request.auth.user!, (request.params as DayParams).day, request.query));

  app.patch('/nutrition/days/:day/log', { preHandler: write('log') }, async (request) =>
    getService().updateDayLog(request.auth.user!, (request.params as DayParams).day, request.body));

  app.post('/nutrition/days/:day/water', { preHandler: write('water') }, async (request) =>
    getService().addWater(request.auth.user!, (request.params as DayParams).day, request.body));

  app.post('/nutrition/days/:day/copy', { preHandler: write('copy', 30) }, async (request, reply) =>
    reply.code(201).send(await getService().copyDay(request.auth.user!, (request.params as DayParams).day, request.body)));

  app.get('/nutrition/history', { preHandler: [app.requireAuth] }, async (request) =>
    getService().history(request.auth.user!, request.query));

  app.post('/nutrition/entries', { preHandler: write('entries') }, async (request, reply) =>
    reply.code(201).send(await getService().createEntry(request.auth.user!, request.body)));

  app.patch('/nutrition/entries/:id', { preHandler: write('entries') }, async (request) =>
    getService().updateEntry(request.auth.user!, (request.params as IdParams).id, request.body));

  app.delete('/nutrition/entries/:id', { preHandler: write('entries') }, async (request, reply) => {
    await getService().deleteEntry(request.auth.user!, (request.params as IdParams).id);
    return reply.code(204).send();
  });

  app.get('/nutrition/saved-days', { preHandler: [app.requireAuth] }, async (request) =>
    getService().listSavedDays(request.auth.user!));

  app.post('/nutrition/saved-days', { preHandler: write('saved-days', 30) }, async (request, reply) =>
    reply.code(201).send(await getService().createSavedDay(request.auth.user!, request.body)));

  app.patch('/nutrition/saved-days/:id', { preHandler: write('saved-days', 30) }, async (request) =>
    getService().updateSavedDay(request.auth.user!, (request.params as IdParams).id, request.body));

  app.delete('/nutrition/saved-days/:id', { preHandler: write('saved-days', 30) }, async (request, reply) => {
    await getService().deleteSavedDay(request.auth.user!, (request.params as IdParams).id);
    return reply.code(204).send();
  });

  app.post('/nutrition/saved-days/:id/apply', { preHandler: write('saved-days', 30) }, async (request, reply) =>
    reply.code(201).send(await getService().applySavedDay(request.auth.user!, (request.params as IdParams).id, request.body)));

  // Suche und Barcode fragen ggf. Open Food Facts: enger begrenzt, um die freie API zu schonen.
  app.get('/nutrition/foods/search', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'nutrition.foods.search', max: 40, windowMs: 60_000 })],
  }, async (request) => getService().searchFoods(request.auth.user!, request.query));

  app.get('/nutrition/foods', { preHandler: [app.requireAuth] }, async (request) =>
    getService().listFoods(request.auth.user!, request.query));

  app.get('/nutrition/foods/barcode/:code', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'nutrition.foods.barcode', max: 30, windowMs: 60_000 })],
  }, async (request) => getService().lookupBarcode(request.auth.user!, (request.params as { code: string }).code));

  app.get('/nutrition/foods/:id', { preHandler: [app.requireAuth] }, async (request) =>
    getService().getFood(request.auth.user!, (request.params as IdParams).id));

  app.post('/nutrition/foods', { preHandler: write('foods.create', 20) }, async (request, reply) =>
    reply.code(201).send(await getService().createCustomFood(request.auth.user!, request.body)));

  app.put('/nutrition/foods/:id/favorite', { preHandler: write('favorites') }, async (request) =>
    getService().setFavorite(request.auth.user!, (request.params as IdParams).id, true));

  app.delete('/nutrition/foods/:id/favorite', { preHandler: write('favorites') }, async (request) =>
    getService().setFavorite(request.auth.user!, (request.params as IdParams).id, false));

  app.get('/nutrition/recipes', { preHandler: [app.requireAuth] }, async (request) =>
    getService().listRecipes(request.auth.user!, request.query));

  app.get('/nutrition/recipes/:id', { preHandler: [app.requireAuth] }, async (request) =>
    getService().getRecipe(request.auth.user!, (request.params as IdParams).id));

  app.put('/nutrition/recipes/:id/bookmark', { preHandler: write('bookmarks') }, async (request) =>
    getService().setRecipeBookmark(request.auth.user!, (request.params as IdParams).id, true));

  app.delete('/nutrition/recipes/:id/bookmark', { preHandler: write('bookmarks') }, async (request) =>
    getService().setRecipeBookmark(request.auth.user!, (request.params as IdParams).id, false));

  app.get('/nutrition/plan', { preHandler: [app.requireAuth] }, async (request) =>
    getService().getPlanWeek(request.auth.user!, request.query));

  app.get('/nutrition/plan/shopping-list', { preHandler: [app.requireAuth] }, async (request) =>
    getService().getShoppingList(request.auth.user!, request.query));

  app.post('/nutrition/plan/items', { preHandler: write('plan') }, async (request, reply) =>
    reply.code(201).send(await getService().createPlanItem(request.auth.user!, request.body)));

  app.delete('/nutrition/plan/items/:id', { preHandler: write('plan') }, async (request, reply) => {
    await getService().deletePlanItem(request.auth.user!, (request.params as IdParams).id);
    return reply.code(204).send();
  });

  app.post('/nutrition/plan/apply', { preHandler: write('plan.apply', 30) }, async (request, reply) =>
    reply.code(201).send(await getService().applyPlan(request.auth.user!, request.body)));

  app.get('/nutrition/analytics', { preHandler: [app.requireAuth] }, async (request) => {
    const { tz_offset: tzOffset, ...rest } = (request.query ?? {}) as Record<string, unknown>;
    return getService().analytics(request.auth.user!, rest, { tz_offset: tzOffset });
  });

  app.get('/nutrition/adjustment', { preHandler: [app.requireAuth] }, async (request) => {
    const { tz_offset: tzOffset, ...rest } = (request.query ?? {}) as Record<string, unknown>;
    return getService().getAdjustment(request.auth.user!, rest, { tz_offset: tzOffset });
  });

  app.post('/nutrition/adjustment/apply', { preHandler: write('adjustment', 10) }, async (request) =>
    getService().applyAdjustment(request.auth.user!, request.body, request.query));

  app.post('/nutrition/photo/analyze', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'nutrition.photo', max: 6, windowMs: 60_000 })],
    bodyLimit: MAX_PHOTO_BASE64_LENGTH + 4096,
  }, async (request) => getService().analyzePhoto(request.auth.user!, request.body, request.query));
};
