import { AppError } from '../../errors/appError.js';
import { findBlockedTerms, normalizeForFilter } from '../moderation/wordFilter.js';

/**
 * B6: GIFs and stickers from GIPHY. The key stays in the backend; every request carries the
 * fixed content rating. Search terms of single people never reach GIPHY with their identity
 * (requests come from the backend). Results are cached for a few minutes so the key's quota
 * lasts.
 */
export type GifMediaType = 'gif' | 'sticker';
export type GifRating = 'g' | 'pg' | 'pg-13' | 'r';

export type GifItem = {
  id: string;
  type: GifMediaType;
  title: string | null;
  /** About 200 px wide; shown in the chat bubble. */
  url: string;
  width: number;
  height: number;
  /** Small, lower frame rate; shown in the picker grid. */
  preview_url: string;
  /** Larger rendition for the full-screen view. */
  large_url: string;
};

export type GifPage = { gifs: GifItem[]; next_cursor: string | null };

export type GifProvider = {
  readonly enabled: boolean;
  trending(type: GifMediaType, cursor: string | null): Promise<GifPage>;
  search(type: GifMediaType, query: string, cursor: string | null): Promise<GifPage>;
  /** Loads one item for sending; refuses unknown ids and anything above the rating. */
  get(id: string): Promise<GifItem>;
};

export const GIF_PAGE_SIZE = 24;
const MAX_OFFSET = 4999;
const CACHE_TTL_MS = 5 * 60_000;
const CACHE_MAX = 300;
const TIMEOUT_MS = 5_000;
const API_BASE = 'https://api.giphy.com/v1';
const RATING_ORDER: GifRating[] = ['g', 'pg', 'pg-13', 'r'];
const MEDIA_HOST = /^(media\d*|i)\.giphy\.com$/;
export const GIF_ID_PATTERN = /^[A-Za-z0-9]{1,64}$/;

/** Extra search terms that return nothing (on top of the general word filter). Whole words only. */
const BLOCKED_SEARCH_TERMS = [
  'porn', 'porno', 'sex', 'sexy', 'nude', 'nudes', 'naked', 'nackt', 'nsfw', 'hentai', 'boobs', 'titten',
  'tits', 'dick', 'penis', 'pussy', 'fuck', 'ficken', 'cocaine', 'kokain', 'heroin', 'meth', 'drugs', 'drogen',
  'gore', 'blood', 'blut', 'suicide', 'selbstmord', 'suizid', 'nazi', 'hitler',
].map((term) => normalizeForFilter(term));

export function isBlockedGifSearch(query: string): boolean {
  const normalized = normalizeForFilter(query);
  if (!normalized) return false;
  if (findBlockedTerms(query).length > 0) return true;
  const words = new Set(normalized.split(' '));
  return BLOCKED_SEARCH_TERMS.some((term) => words.has(term));
}

export function ratingAllowed(rating: unknown, limit: GifRating): boolean {
  const index = RATING_ORDER.indexOf(String(rating ?? '').toLowerCase() as GifRating);
  return index >= 0 && index <= RATING_ORDER.indexOf(limit);
}

function mediaUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 600) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && MEDIA_HOST.test(url.hostname) ? url.toString() : null;
  } catch {
    return null;
  }
}

function size(value: unknown): number | null {
  const number = typeof value === 'string' ? Number.parseInt(value, 10) : Number(value);
  return Number.isInteger(number) && number >= 1 && number <= 4096 ? number : null;
}

type Rendition = { url?: unknown; width?: unknown; height?: unknown };
type GiphyItem = {
  id?: unknown;
  title?: unknown;
  rating?: unknown;
  is_sticker?: unknown;
  type?: unknown;
  images?: Record<string, Rendition | undefined>;
};

/** Maps one GIPHY object; null when links or sizes are unusable. */
export function toGifItem(raw: GiphyItem, fallbackType: GifMediaType): GifItem | null {
  if (!raw || typeof raw.id !== 'string' || !GIF_ID_PATTERN.test(raw.id)) return null;
  const images = raw.images ?? {};
  const main = images.fixed_width;
  const url = mediaUrl(main?.url);
  const width = size(main?.width);
  const height = size(main?.height);
  if (!url || !width || !height) return null;
  const preview = mediaUrl(images.fixed_width_downsampled?.url) ?? mediaUrl(images.fixed_width_small?.url) ?? url;
  const large = mediaUrl(images.downsized?.url) ?? mediaUrl(images.downsized_medium?.url) ?? url;
  const sticker = raw.is_sticker === 1 || raw.is_sticker === true || raw.type === 'sticker';
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 200) : '';
  return {
    id: raw.id,
    type: raw.is_sticker === undefined && raw.type === undefined ? fallbackType : (sticker ? 'sticker' : 'gif'),
    title: title || null,
    url,
    width,
    height,
    preview_url: preview,
    large_url: large,
  };
}

function unavailable(): AppError {
  return new AppError(503, 'GIF_UNAVAILABLE', 'GIFs are not available right now.');
}

function notAllowed(): AppError {
  return new AppError(422, 'GIF_NOT_ALLOWED', 'This GIF cannot be sent.');
}

type Fetch = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export function createGiphyProvider(options: {
  apiKey: string | null | undefined;
  rating?: GifRating;
  fetchImpl?: Fetch;
  now?: () => number;
}): GifProvider {
  const apiKey = options.apiKey?.trim() || null;
  const rating = options.rating ?? 'pg';
  const fetchImpl: Fetch = options.fetchImpl ?? ((url, init) => fetch(url, init));
  const now = options.now ?? Date.now;
  const cache = new Map<string, { expires: number; value: GifPage }>();

  async function call(path: string, params: Record<string, string>): Promise<{ status: number; body: unknown }> {
    if (!apiKey) throw unavailable();
    const query = new URLSearchParams({ api_key: apiKey, rating, ...params });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetchImpl(`${API_BASE}${path}?${query.toString()}`, { signal: controller.signal });
      const body = response.ok ? await response.json() : null;
      return { status: response.status, body };
    } catch {
      throw unavailable();
    } finally {
      clearTimeout(timer);
    }
  }

  async function page(key: string, path: string, type: GifMediaType, params: Record<string, string>, cursor: string | null): Promise<GifPage> {
    const offset = Math.min(MAX_OFFSET, Math.max(0, Number.parseInt(cursor ?? '0', 10) || 0));
    const cacheKey = `${key}|${offset}`;
    const hit = cache.get(cacheKey);
    if (hit && hit.expires > now()) return hit.value;

    const { status, body } = await call(path, { ...params, limit: String(GIF_PAGE_SIZE), offset: String(offset) });
    if (status < 200 || status >= 300 || !body || typeof body !== 'object') throw unavailable();
    const data = Array.isArray((body as { data?: unknown }).data) ? (body as { data: GiphyItem[] }).data : [];
    const pagination = (body as { pagination?: { total_count?: unknown; count?: unknown } }).pagination ?? {};
    const count = Number(pagination.count ?? data.length) || data.length;
    const total = Number(pagination.total_count ?? 0) || 0;
    const nextOffset = offset + count;
    const value: GifPage = {
      gifs: data.map((item) => toGifItem(item, type)).filter((item): item is GifItem => item !== null),
      next_cursor: count > 0 && nextOffset < total && nextOffset <= MAX_OFFSET ? String(nextOffset) : null,
    };

    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
    cache.set(cacheKey, { expires: now() + CACHE_TTL_MS, value });
    return value;
  }

  return {
    enabled: Boolean(apiKey),
    trending(type, cursor) {
      return page(`trending|${type}`, `/${type === 'sticker' ? 'stickers' : 'gifs'}/trending`, type, {}, cursor);
    },
    async search(type, query, cursor) {
      const q = query.trim().replace(/\s+/g, ' ').slice(0, 50);
      if (!q || isBlockedGifSearch(q)) return { gifs: [], next_cursor: null };
      return page(`search|${type}|${q.toLowerCase()}`, `/${type === 'sticker' ? 'stickers' : 'gifs'}/search`, type, { q, lang: 'de' }, cursor);
    },
    async get(id) {
      if (!GIF_ID_PATTERN.test(id)) throw notAllowed();
      const { status, body } = await call(`/gifs/${encodeURIComponent(id)}`, {});
      if (status === 404 || status === 400) throw notAllowed();
      if (status < 200 || status >= 300 || !body || typeof body !== 'object') throw unavailable();
      const raw = (body as { data?: GiphyItem }).data;
      if (!raw || !ratingAllowed(raw.rating, rating)) throw notAllowed();
      const item = toGifItem(raw, 'gif');
      if (!item) throw notAllowed();
      return item;
    },
  };
}
