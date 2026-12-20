import { ProfileApiError, requestProfileV1 } from '../../../profile/services/profiles';

/**
 * Ernährungs-Tool: alle Daten laufen über /v1/nutrition im Backend (keine direkten
 * Supabase-Zugriffe). Nährwerte von Lebensmitteln und Rezepten rechnet das Backend.
 */

const REQUEST_TIMEOUT_MS = 20_000;
const PHOTO_TIMEOUT_MS = 60_000;

async function request(path, init = {}, { timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  let didTimeout = false;
  const timeout = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);
  try {
    return await requestProfileV1(path, { ...init, signal: controller.signal }, (payload) => payload);
  } catch (error) {
    if (didTimeout) throw new ProfileApiError('Nutrition request timed out.', { code: 'NUTRITION_TIMEOUT' });
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function json(method, body) {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  };
}

function query(params) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}

const tzOffset = () => new Date().getTimezoneOffset();

const ERROR_MESSAGES = {
  NUTRITION_TIMEOUT: 'Die Verbindung hat zu lange gedauert. Bitte versuche es erneut.',
  PROFILE_API_NETWORK_ERROR: 'Keine Verbindung. Prüfe dein Internet und versuche es erneut.',
  NUTRITION_DAY_FULL: 'Für diesen Tag sind schon sehr viele Einträge gespeichert.',
  NUTRITION_SAVED_DAY_LIMIT: 'Du hast schon 30 Tage gespeichert. Lösche zuerst einen.',
  NUTRITION_DAY_EMPTY: 'Für diesen Tag ist noch nichts eingetragen.',
  NUTRITION_RECIPE_NOT_FOUND: 'Dieses Rezept wurde nicht gefunden.',
  NUTRITION_ENTRY_NOT_FOUND: 'Dieser Eintrag existiert nicht mehr.',
  NUTRITION_PLAN_ITEM_NOT_FOUND: 'Dieser Planeintrag existiert nicht mehr.',
  NUTRITION_SAVED_DAY_NOT_FOUND: 'Dieser gespeicherte Tag existiert nicht mehr.',
  NUTRITION_FOOD_NOT_FOUND: 'Dieses Lebensmittel wurde nicht gefunden.',
  NUTRITION_FOOD_DATABASE_UNAVAILABLE: 'Die Lebensmittel-Datenbank ist gerade nicht erreichbar.',
  NUTRITION_PHOTO_DISABLED: 'Die KI-Fotoerkennung ist gerade nicht verfügbar.',
  NUTRITION_PHOTO_LIMIT: 'Du hast dein Tageslimit für KI-Fotos erreicht. Morgen geht es weiter.',
  NUTRITION_PHOTO_FAILED: 'Das Foto konnte nicht ausgewertet werden. Versuche es mit einem anderen Foto.',
  NUTRITION_ADJUSTMENT_CHANGED: 'Der Vorschlag hat sich gerade geändert. Bitte prüfe ihn noch einmal.',
  NUTRITION_GOALS_MISSING: 'Lege zuerst deine Ziele fest.',
  RATE_LIMITED: 'Zu viele Anfragen. Warte kurz und versuche es erneut.',
  VALIDATION_ERROR: 'Bitte prüfe deine Eingaben.',
};

export function nutritionErrorMessage(error, fallback = 'Das hat nicht geklappt. Bitte versuche es erneut.') {
  return ERROR_MESSAGES[error?.code] ?? fallback;
}

export function errorCode(error) {
  return error?.code ?? null;
}

// Ziele
export const getGoals = () => request('/v1/nutrition/goals');
export const saveGoals = (goals) => request('/v1/nutrition/goals', json('PUT', goals));

// Tag
export const getDay = (day) => request(`/v1/nutrition/days/${day}${query({ tz_offset: tzOffset() })}`);
export const addWater = (day, deltaMl) => request(`/v1/nutrition/days/${day}/water`, json('POST', { delta_ml: deltaMl }));
export const updateDayLog = (day, patch) => request(`/v1/nutrition/days/${day}/log`, json('PATCH', patch));
export const copyDay = (day, targetDay, meal) => request(`/v1/nutrition/days/${day}/copy`, json('POST', { target_day: targetDay, ...(meal ? { meal } : {}) }));
export const getHistory = (from, to) => request(`/v1/nutrition/history${query({ from, to })}`);

// Einträge
export const createEntry = (entry) => request('/v1/nutrition/entries', json('POST', entry));
export const updateEntry = (id, patch) => request(`/v1/nutrition/entries/${id}`, json('PATCH', patch));
export const deleteEntry = (id) => request(`/v1/nutrition/entries/${id}`, { method: 'DELETE' });

// Gespeicherte Tage
export const listSavedDays = () => request('/v1/nutrition/saved-days');
export const createSavedDay = (name, day) => request('/v1/nutrition/saved-days', json('POST', { name, day }));
export const updateSavedDay = (id, patch) => request(`/v1/nutrition/saved-days/${id}`, json('PATCH', patch));
export const deleteSavedDay = (id) => request(`/v1/nutrition/saved-days/${id}`, { method: 'DELETE' });
export const applySavedDay = (id, day) => request(`/v1/nutrition/saved-days/${id}/apply`, json('POST', { day }));

// Lebensmittel
export const searchFoods = (q) => request(`/v1/nutrition/foods/search${query({ q })}`);
export const listFoods = (list) => request(`/v1/nutrition/foods${query({ list })}`);
export const getFood = (id) => request(`/v1/nutrition/foods/${id}`);
export const lookupBarcode = (code) => request(`/v1/nutrition/foods/barcode/${encodeURIComponent(code)}`);
export const createCustomFood = (food) => request('/v1/nutrition/foods', json('POST', food));
export const setFavorite = (id, favorite) => request(`/v1/nutrition/foods/${id}/favorite`, { method: favorite ? 'PUT' : 'DELETE' });

// Rezepte
export const listRecipes = (params = {}) => request(`/v1/nutrition/recipes${query(params)}`);
export const getRecipe = (id) => request(`/v1/nutrition/recipes/${id}`);
export const setRecipeBookmark = (id, bookmarked) => request(`/v1/nutrition/recipes/${id}/bookmark`, { method: bookmarked ? 'PUT' : 'DELETE' });

// Planer
export const getPlanWeek = (weekStartDay) => request(`/v1/nutrition/plan${query({ week_start: weekStartDay })}`);
export const getShoppingList = (weekStartDay) => request(`/v1/nutrition/plan/shopping-list${query({ week_start: weekStartDay })}`);
export const createPlanItem = (item) => request('/v1/nutrition/plan/items', json('POST', item));
export const deletePlanItem = (id) => request(`/v1/nutrition/plan/items/${id}`, { method: 'DELETE' });
export const applyPlan = (day, meal) => request('/v1/nutrition/plan/apply', json('POST', { day, ...(meal ? { meal } : {}) }));

// Auswertung & Kalorienanpassung
export const getAnalytics = (range, endDay) => request(`/v1/nutrition/analytics${query({ range, end_day: endDay, tz_offset: tzOffset() })}`);
export const getAdjustment = (today) => request(`/v1/nutrition/adjustment${query({ today, tz_offset: tzOffset() })}`);
export const applyAdjustment = (today, expectedKcal) => request(
  `/v1/nutrition/adjustment/apply${query({ tz_offset: tzOffset() })}`,
  json('POST', { today, expected_kcal: expectedKcal }),
);

// KI-Foto
export const analyzePhoto = (today, base64, mediaType = 'image/jpeg') => request(
  `/v1/nutrition/photo/analyze${query({ today })}`,
  json('POST', { media_type: mediaType, image_base64: base64 }),
  { timeoutMs: PHOTO_TIMEOUT_MS },
);
