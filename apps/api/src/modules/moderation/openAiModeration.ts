import { ModerationProviderError, type ModerationProvider, type ProviderResult } from './moderationTypes.js';

const ENDPOINT = 'https://api.openai.com/v1/moderations';

type FetchLike = (url: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

type OpenAiModerationResponse = {
  results?: Array<{
    flagged?: boolean;
    categories?: Record<string, boolean | null>;
    category_scores?: Record<string, number | null>;
  }>;
};

export type OpenAiModerationOptions = {
  apiKey: string;
  model: string;
  timeoutMs?: number;
  fetch?: FetchLike;
};

/** Merges the per-input results: flagged if any input is flagged, scores are the maximum. */
export function parseModerationResponse(body: OpenAiModerationResponse): ProviderResult {
  const results = Array.isArray(body?.results) ? body.results : [];
  if (results.length === 0) throw new ModerationProviderError('Moderation response without results', true);

  const categories = new Set<string>();
  const scores: Record<string, number> = {};
  let flagged = false;

  for (const result of results) {
    if (result.flagged) flagged = true;
    for (const [name, value] of Object.entries(result.categories ?? {})) {
      if (value === true) categories.add(name);
    }
    for (const [name, value] of Object.entries(result.category_scores ?? {})) {
      if (typeof value === 'number' && Number.isFinite(value)) scores[name] = Math.max(scores[name] ?? 0, value);
    }
  }

  return { flagged: flagged || categories.size > 0, categories: [...categories].sort(), scores };
}

/**
 * Adapter for the free OpenAI moderation endpoint (text and images). The image goes over as a
 * short-lived presigned URL, so the API never has to download and re-send the file.
 */
export function createOpenAiModerationProvider(options: OpenAiModerationOptions): ModerationProvider {
  const doFetch: FetchLike = options.fetch ?? ((url, init) => fetch(url, init));
  const timeoutMs = options.timeoutMs ?? 10_000;

  return {
    name: 'openai',
    async moderate(input) {
      const payload = input.kind === 'image'
        ? [{ type: 'image_url', image_url: { url: input.url } }]
        : input.text;

      let response: Awaited<ReturnType<FetchLike>>;
      try {
        response = await doFetch(ENDPOINT, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${options.apiKey}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ model: options.model, input: payload }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        throw new ModerationProviderError('Moderation request failed', true);
      }

      if (!response.ok) {
        const retryable = response.status === 429 || response.status >= 500;
        throw new ModerationProviderError(`Moderation provider answered ${response.status}`, retryable);
      }

      let body: OpenAiModerationResponse;
      try {
        body = await response.json() as OpenAiModerationResponse;
      } catch {
        throw new ModerationProviderError('Moderation response was not JSON', true);
      }
      return parseModerationResponse(body);
    },
  };
}
