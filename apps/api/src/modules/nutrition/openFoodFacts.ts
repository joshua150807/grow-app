import type { OffFoodInput } from './nutritionRepository.js';

/**
 * Open Food Facts (https://world.openfoodfacts.org, Daten unter ODbL). Wird nur vom Backend
 * aufgerufen; die App sieht nie die externe API. Es wird nur der Barcode bzw. Suchbegriff
 * gesendet, nie Nutzerdaten.
 */
export type FoodDatabaseClient = {
  lookupBarcode(barcode: string): Promise<OffFoodInput | null>;
  search(query: string): Promise<OffFoodInput[]>;
};

const FIELDS = [
  'code', 'product_name', 'product_name_de', 'generic_name_de', 'brands', 'image_front_small_url',
  'image_small_url', 'serving_quantity', 'nutriments',
].join(',');

type OffProduct = {
  code?: unknown;
  product_name?: unknown;
  product_name_de?: unknown;
  generic_name_de?: unknown;
  brands?: unknown;
  image_front_small_url?: unknown;
  image_small_url?: unknown;
  serving_quantity?: unknown;
  nutriments?: Record<string, unknown>;
};

function finite(value: unknown): number | null {
  const parsed = typeof value === 'string' ? Number(value.replace(',', '.')) : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clamp(value: number, max: number): number {
  return Math.min(max, Math.max(0, round1(value)));
}

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  return trimmed.length > 0 ? trimmed.slice(0, max) : null;
}

/**
 * Macht aus einem OFF-Produkt einen Cache-Eintrag. Produkte ohne Namen oder ohne Kalorien
 * pro 100 g werden verworfen: lieber kein Treffer als falsche Zahlen.
 */
export function normalizeOffProduct(product: OffProduct): OffFoodInput | null {
  const barcode = typeof product.code === 'string' ? product.code.trim() : '';
  if (!/^[0-9]{6,14}$/.test(barcode)) return null;

  const name = cleanText(product.product_name_de, 160)
    ?? cleanText(product.product_name, 160)
    ?? cleanText(product.generic_name_de, 160);
  if (!name) return null;

  const nutriments = product.nutriments ?? {};
  let kcal = finite(nutriments['energy-kcal_100g']);
  if (kcal === null) {
    const kj = finite(nutriments['energy-kj_100g']) ?? finite(nutriments.energy_100g);
    kcal = kj === null ? null : kj / 4.184;
  }
  if (kcal === null || kcal < 0 || kcal > 950) return null;

  const protein = finite(nutriments.proteins_100g) ?? 0;
  const carbs = finite(nutriments.carbohydrates_100g) ?? 0;
  const fat = finite(nutriments.fat_100g) ?? 0;
  const fiber = finite(nutriments.fiber_100g);
  // Offensichtlich kaputte Datensätze (mehr als 100 g Nährstoffe auf 100 g) verwerfen.
  if (protein + carbs + fat > 105) return null;

  const brand = cleanText(typeof product.brands === 'string' ? product.brands.split(',')[0] : null, 120);
  const imageCandidate = cleanText(product.image_front_small_url, 500) ?? cleanText(product.image_small_url, 500);
  const image = imageCandidate && /^https:\/\/images\.openfoodfacts\.(org|net)\//.test(imageCandidate)
    ? imageCandidate
    : null;
  const serving = finite(product.serving_quantity);

  return {
    barcode,
    name,
    brand,
    image_url: image,
    kcal_100g: clamp(kcal, 950),
    protein_100g: clamp(protein, 100),
    carbs_100g: clamp(carbs, 100),
    fat_100g: clamp(fat, 100),
    fiber_100g: fiber === null ? null : clamp(fiber, 100),
    serving_g: serving !== null && serving >= 1 && serving <= 5000 ? round1(serving) : null,
  };
}

export function createOpenFoodFactsClient({
  baseUrl = 'https://world.openfoodfacts.org',
  userAgent,
  timeoutMs = 6000,
  fetchImpl = fetch,
}: {
  baseUrl?: string;
  userAgent: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): FoodDatabaseClient {
  async function getJson(url: string): Promise<unknown> {
    const response = await fetchImpl(url, {
      headers: { 'User-Agent': userAgent, Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Open Food Facts responded with ${response.status}.`);
    return response.json();
  }

  return {
    async lookupBarcode(barcode) {
      const payload = await getJson(
        `${baseUrl}/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${FIELDS}`,
      ) as { status?: unknown; product?: OffProduct } | null;
      if (!payload || payload.status === 0 || !payload.product) return null;
      return normalizeOffProduct({ ...payload.product, code: payload.product.code ?? barcode });
    },

    async search(query) {
      const params = new URLSearchParams({
        search_terms: query,
        search_simple: '1',
        action: 'process',
        json: '1',
        page_size: '20',
        fields: FIELDS,
        lc: 'de',
        cc: 'de',
      });
      const payload = await getJson(`${baseUrl}/cgi/search.pl?${params.toString()}`) as { products?: OffProduct[] } | null;
      const products = Array.isArray(payload?.products) ? payload.products : [];
      const seen = new Set<string>();
      const foods: OffFoodInput[] = [];
      for (const product of products) {
        const food = normalizeOffProduct(product);
        if (food && !seen.has(food.barcode)) {
          seen.add(food.barcode);
          foods.push(food);
        }
      }
      return foods;
    },
  };
}
