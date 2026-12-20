import { describe, expect, it, vi } from 'vitest';
import { detectImageType } from '../src/modules/media/fileSignature.js';
import { r2Endpoint, readR2Settings } from '../src/modules/media/r2Storage.js';
import { createModerationService, decide, MAX_ATTEMPTS } from '../src/modules/moderation/moderationService.js';
import { ModerationProviderError, type ModerationProvider } from '../src/modules/moderation/moderationTypes.js';
import { createOpenAiModerationProvider, parseModerationResponse } from '../src/modules/moderation/openAiModeration.js';
import { findBlockedTerms } from '../src/modules/moderation/wordFilter.js';

const noSleep = async () => undefined;

function provider(moderate: ModerationProvider['moderate']): ModerationProvider {
  return { name: 'openai', moderate: vi.fn(moderate) };
}

describe('moderation decision', () => {
  it('approves clean content', () => {
    expect(decide({ flagged: false, categories: [], scores: { sexual: 0.01 } })).toBe('approved');
  });

  it('queues flagged content for review', () => {
    expect(decide({ flagged: true, categories: ['violence'], scores: { violence: 0.9 } })).toBe('pending_review');
  });

  it('blocks sexual content involving minors, even when only the score is high', () => {
    expect(decide({ flagged: true, categories: ['sexual', 'sexual/minors'], scores: {} })).toBe('blocked');
    expect(decide({ flagged: false, categories: [], scores: { 'sexual/minors': 0.6 } })).toBe('blocked');
  });
});

describe('moderation service (fail-closed)', () => {
  it('sends images to the provider and maps the result', async () => {
    const openai = provider(async () => ({ flagged: false, categories: [], scores: { sexual: 0.02 } }));
    const outcome = await createModerationService(openai, noSleep).moderateImage('https://signed/x');
    expect(openai.moderate).toHaveBeenCalledWith({ kind: 'image', url: 'https://signed/x' });
    expect(outcome).toMatchObject({ decision: 'approved', provider: 'openai', attempts: 1, error: null });
  });

  it('queues everything for review when no provider is configured', async () => {
    const outcome = await createModerationService(null).moderateImage('https://signed/x');
    expect(outcome).toMatchObject({ decision: 'pending_review', provider: 'unavailable', attempts: 0 });
  });

  it('retries retryable failures three times, then queues for review', async () => {
    const sleep = vi.fn(noSleep);
    const openai = provider(async () => { throw new ModerationProviderError('Moderation provider answered 503', true); });
    const outcome = await createModerationService(openai, sleep).moderateImage('https://signed/x');
    expect(openai.moderate).toHaveBeenCalledTimes(MAX_ATTEMPTS);
    expect(MAX_ATTEMPTS).toBe(4);
    expect(sleep).toHaveBeenCalledTimes(3);
    expect(outcome).toMatchObject({ decision: 'pending_review', error: 'Moderation provider answered 503', attempts: 4 });
  });

  it('succeeds after a transient failure', async () => {
    let calls = 0;
    const openai = provider(async () => {
      calls += 1;
      if (calls === 1) throw new ModerationProviderError('Moderation request failed', true);
      return { flagged: false, categories: [], scores: {} };
    });
    const outcome = await createModerationService(openai, noSleep).moderateImage('https://signed/x');
    expect(outcome).toMatchObject({ decision: 'approved', attempts: 2 });
  });

  it('does not retry non-retryable failures (e.g. bad key)', async () => {
    const openai = provider(async () => { throw new ModerationProviderError('Moderation provider answered 401', false); });
    const outcome = await createModerationService(openai, noSleep).moderateImage('https://signed/x');
    expect(openai.moderate).toHaveBeenCalledTimes(1);
    expect(outcome.decision).toBe('pending_review');
  });

  it('runs the word filter before the provider for text', async () => {
    const openai = provider(async () => ({ flagged: false, categories: [], scores: {} }));
    const service = createModerationService(openai, noSleep);
    const hit = await service.moderateText('Sieg   Heil!!');
    expect(hit).toMatchObject({ decision: 'pending_review', provider: 'word_filter', categories: ['word_filter'] });
    expect(openai.moderate).not.toHaveBeenCalled();

    const clean = await service.moderateText('Starkes Training heute!');
    expect(clean.decision).toBe('approved');
    expect(openai.moderate).toHaveBeenCalledWith({ kind: 'text', text: 'Starkes Training heute!' });
  });
});

describe('word filter', () => {
  it('finds listed terms with leetspeak, case and punctuation', () => {
    expect(findBlockedTerms('K1LL yourself')).toEqual(['kill yourself']);
    expect(findBlockedTerms('kys.')).toEqual(['kys']);
    expect(findBlockedTerms('häng dich auf')).toEqual(['häng dich auf']);
  });

  it('only matches whole words', () => {
    expect(findBlockedTerms('Keys und Skyscraper')).toEqual([]);
    expect(findBlockedTerms('')).toEqual([]);
  });
});

describe('OpenAI moderation adapter', () => {
  it('merges results: flagged categories and maximum scores', () => {
    expect(parseModerationResponse({
      results: [
        { flagged: false, categories: { sexual: false }, category_scores: { sexual: 0.1 } },
        { flagged: true, categories: { violence: true, sexual: false }, category_scores: { sexual: 0.3, violence: 0.8 } },
      ],
    })).toEqual({ flagged: true, categories: ['violence'], scores: { sexual: 0.3, violence: 0.8 } });
  });

  it('treats an empty response as a retryable failure', () => {
    expect(() => parseModerationResponse({ results: [] })).toThrow(ModerationProviderError);
  });

  it('posts the image as image_url with the key only in the header', async () => {
    const fetch = vi.fn(async () => ({
      ok: true, status: 200, json: async () => ({ results: [{ flagged: false, categories: {}, category_scores: {} }] }),
    }));
    const adapter = createOpenAiModerationProvider({ apiKey: 'sk-test', model: 'omni-moderation-latest', fetch });
    await adapter.moderate({ kind: 'image', url: 'https://signed/x' });

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/moderations');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer sk-test');
    expect(JSON.parse(init.body as string)).toEqual({
      model: 'omni-moderation-latest',
      input: [{ type: 'image_url', image_url: { url: 'https://signed/x' } }],
    });
  });

  it('marks 429/5xx and network errors retryable, 4xx not', async () => {
    const answer = (status: number) => createOpenAiModerationProvider({
      apiKey: 'k', model: 'm', fetch: async () => ({ ok: false, status, json: async () => ({}) }),
    });
    await expect(answer(429).moderate({ kind: 'text', text: 'x' })).rejects.toMatchObject({ retryable: true });
    await expect(answer(503).moderate({ kind: 'text', text: 'x' })).rejects.toMatchObject({ retryable: true });
    await expect(answer(400).moderate({ kind: 'text', text: 'x' })).rejects.toMatchObject({ retryable: false });

    const offline = createOpenAiModerationProvider({ apiKey: 'k', model: 'm', fetch: async () => { throw new Error('offline'); } });
    await expect(offline.moderate({ kind: 'text', text: 'x' })).rejects.toMatchObject({ retryable: true });
  });
});

describe('file signatures', () => {
  it('detects jpeg, png and webp from the header', () => {
    expect(detectImageType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(detectImageType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(detectImageType(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]))).toBe('image/webp');
  });

  it('rejects everything else', () => {
    expect(detectImageType(new TextEncoder().encode('<html>'))).toBeNull();
    expect(detectImageType(Uint8Array.from([0xff, 0xd8]))).toBeNull();
    expect(detectImageType(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x41, 0x56, 0x49, 0x20]))).toBeNull();
  });
});

describe('R2 settings', () => {
  const valid = {
    R2_ACCOUNT_ID: 'a'.repeat(32),
    R2_ACCESS_KEY_ID: 'key',
    R2_SECRET_ACCESS_KEY: 'secret',
    R2_SOCIAL_BUCKET: 'grow-social-media',
    R2_JURISDICTION: 'eu',
  };

  it('uses the EU endpoint for EU buckets', () => {
    const settings = readR2Settings(valid);
    expect(settings).toMatchObject({ bucket: 'grow-social-media', jurisdiction: 'eu' });
    expect(r2Endpoint(settings!)).toBe(`https://${'a'.repeat(32)}.eu.r2.cloudflarestorage.com`);
    expect(r2Endpoint({ accountId: 'b'.repeat(32), jurisdiction: null })).toBe(`https://${'b'.repeat(32)}.r2.cloudflarestorage.com`);
  });

  it('switches uploads off instead of crashing on missing or malformed values', () => {
    expect(readR2Settings({ ...valid, R2_SECRET_ACCESS_KEY: '' })).toBeNull();
    expect(readR2Settings({ ...valid, R2_ACCOUNT_ID: 'not-an-id' })).toBeNull();
    expect(readR2Settings({ ...valid, R2_SOCIAL_BUCKET: 'Grow_Media' })).toBeNull();
    expect(readR2Settings({ ...valid, R2_JURISDICTION: 'mars' })).toBeNull();
    expect(readR2Settings({ ...valid, R2_JURISDICTION: undefined })).toMatchObject({ jurisdiction: null });
  });
});
