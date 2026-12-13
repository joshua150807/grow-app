import { describe, expect, it, vi } from 'vitest';
import { createGiphyProvider, isBlockedGifSearch, ratingAllowed, toGifItem } from '../src/modules/community/gifProvider.js';

const rendition = (name: string, width = '200', height = '150') => ({ url: `https://media2.giphy.com/media/abc/${name}.gif?cid=x`, width, height });
const giphyItem = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: `Title ${id}`,
  rating: 'g',
  images: {
    fixed_width: rendition('200w'),
    fixed_width_downsampled: rendition('200w_d'),
    downsized: rendition('giphy-downsized', '480', '360'),
  },
  ...extra,
});

function fetchReturning(body: unknown, status = 200) {
  return vi.fn(async (_url: string) => ({ ok: status >= 200 && status < 300, status, json: async () => body }));
}

describe('GIPHY items (B6)', () => {
  it('maps renditions and keeps only GIPHY media links', () => {
    expect(toGifItem(giphyItem('abc123'), 'gif')).toEqual({
      id: 'abc123', type: 'gif', title: 'Title abc123',
      url: 'https://media2.giphy.com/media/abc/200w.gif?cid=x', width: 200, height: 150,
      preview_url: 'https://media2.giphy.com/media/abc/200w_d.gif?cid=x',
      large_url: 'https://media2.giphy.com/media/abc/giphy-downsized.gif?cid=x',
    });
    expect(toGifItem(giphyItem('s1', { is_sticker: 1 }), 'gif')?.type).toBe('sticker');
    expect(toGifItem(giphyItem('s2'), 'sticker')?.type).toBe('sticker');
    expect(toGifItem(giphyItem('x', { images: { fixed_width: { url: 'https://evil.test/a.gif', width: '200', height: '100' } } }), 'gif')).toBeNull();
    expect(toGifItem(giphyItem('x', { images: { fixed_width: { url: 'http://media.giphy.com/a.gif', width: '200', height: '100' } } }), 'gif')).toBeNull();
    expect(toGifItem(giphyItem('x', { images: { fixed_width: rendition('a', '0', '100') } }), 'gif')).toBeNull();
    expect(toGifItem(giphyItem('bad id!'), 'gif')).toBeNull();
  });

  it('allows ratings up to the limit only', () => {
    expect(ratingAllowed('g', 'pg')).toBe(true);
    expect(ratingAllowed('pg', 'pg')).toBe(true);
    expect(ratingAllowed('pg-13', 'pg')).toBe(false);
    expect(ratingAllowed('r', 'pg-13')).toBe(false);
    expect(ratingAllowed(undefined, 'pg')).toBe(false);
    expect(ratingAllowed('PG', 'pg')).toBe(true);
  });

  it('blocks searches for adult, drug, violence and hate terms', () => {
    for (const query of ['porno', 'Sexy Girl', 'nackt', 'Kokain', 'heil hitler', 'n4ckt']) expect(isBlockedGifSearch(query)).toBe(true);
    for (const query of ['Geburtstag', 'happy dance', 'Sextett', 'Blutorange']) expect(isBlockedGifSearch(query)).toBe(false);
  });
});

describe('GIPHY provider (B6)', () => {
  it('is disabled without a key and answers 503', async () => {
    const provider = createGiphyProvider({ apiKey: '  ' });
    expect(provider.enabled).toBe(false);
    await expect(provider.trending('gif', null)).rejects.toMatchObject({ statusCode: 503, code: 'GIF_UNAVAILABLE' });
  });

  it('sends the key and the fixed rating, pages with a cursor and caches for five minutes', async () => {
    const fetchImpl = fetchReturning({ data: [giphyItem('a1'), giphyItem('a2')], pagination: { total_count: 100, count: 24, offset: 0 } });
    let time = 0;
    const provider = createGiphyProvider({ apiKey: 'key', rating: 'pg', fetchImpl, now: () => time });
    const first = await provider.search('gif', '  Happy   Dance ', null);
    expect(first.gifs.map((gif) => gif.id)).toEqual(['a1', 'a2']);
    expect(first.next_cursor).toBe('24');
    const url = new URL(fetchImpl.mock.calls[0]![0]);
    expect(url.origin + url.pathname).toBe('https://api.giphy.com/v1/gifs/search');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ api_key: 'key', rating: 'pg', q: 'Happy Dance', lang: 'de', limit: '24', offset: '0' });

    await provider.search('gif', 'happy dance', null);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    time = 5 * 60_000 + 1;
    await provider.search('gif', 'happy dance', null);
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    await provider.trending('sticker', '48');
    const trending = new URL(fetchImpl.mock.calls[2]![0]);
    expect(trending.pathname).toBe('/v1/stickers/trending');
    expect(trending.searchParams.get('offset')).toBe('48');
  });

  it('returns nothing for blocked searches without asking GIPHY', async () => {
    const fetchImpl = fetchReturning({ data: [] });
    const provider = createGiphyProvider({ apiKey: 'key', fetchImpl });
    expect(await provider.search('gif', 'porn', null)).toEqual({ gifs: [], next_cursor: null });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('ends paging at the last result', async () => {
    const fetchImpl = fetchReturning({ data: [giphyItem('a1')], pagination: { total_count: 25, count: 1, offset: 24 } });
    const provider = createGiphyProvider({ apiKey: 'key', fetchImpl });
    expect((await provider.trending('gif', '24')).next_cursor).toBeNull();
  });

  it('loads one item for sending and refuses unknown or too explicit ones', async () => {
    const ok = createGiphyProvider({ apiKey: 'key', fetchImpl: fetchReturning({ data: giphyItem('a1', { rating: 'pg' }) }) });
    expect((await ok.get('a1')).id).toBe('a1');
    const explicit = createGiphyProvider({ apiKey: 'key', rating: 'pg', fetchImpl: fetchReturning({ data: giphyItem('a1', { rating: 'pg-13' }) }) });
    await expect(explicit.get('a1')).rejects.toMatchObject({ statusCode: 422, code: 'GIF_NOT_ALLOWED' });
    const missing = createGiphyProvider({ apiKey: 'key', fetchImpl: fetchReturning(null, 404) });
    await expect(missing.get('a1')).rejects.toMatchObject({ statusCode: 422 });
    await expect(missing.get('../x')).rejects.toMatchObject({ statusCode: 422 });
  });

  it('answers 503 when GIPHY is down or rate limited', async () => {
    const down = createGiphyProvider({ apiKey: 'key', fetchImpl: vi.fn(async () => { throw new Error('offline'); }) });
    await expect(down.trending('gif', null)).rejects.toMatchObject({ statusCode: 503, code: 'GIF_UNAVAILABLE' });
    const limited = createGiphyProvider({ apiKey: 'key', fetchImpl: fetchReturning(null, 429) });
    await expect(limited.trending('gif', null)).rejects.toMatchObject({ statusCode: 503 });
    await expect(limited.get('a1')).rejects.toMatchObject({ statusCode: 503 });
  });
});
