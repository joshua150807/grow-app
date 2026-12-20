import { config } from '../../config/index.js';
import { createOpenAiModerationProvider } from './openAiModeration.js';
import {
  ModerationProviderError,
  type ModerationDecision,
  type ModerationOutcome,
  type ModerationProvider,
  type ProviderResult,
} from './moderationTypes.js';
import { findBlockedTerms } from './wordFilter.js';

/** Categories that block at once (not just queue) and mark the account for review. */
const BLOCKING_CATEGORIES = new Set(['sexual/minors']);
/** Score for a blocking category that counts as a hit even if the provider did not flag it. */
const BLOCKING_SCORE = 0.5;

/** 1 attempt + up to 3 retries (scope: "bis zu drei neue Versuche"). */
export const MAX_ATTEMPTS = 4;
const RETRY_DELAYS_MS = [500, 1500, 3000];

export type ModerationService = {
  moderateImage(url: string): Promise<ModerationOutcome>;
  moderateText(text: string): Promise<ModerationOutcome>;
};

export function decide(result: ProviderResult): ModerationDecision {
  const blocking = result.categories.some((category) => BLOCKING_CATEGORIES.has(category))
    || [...BLOCKING_CATEGORIES].some((category) => (result.scores[category] ?? 0) >= BLOCKING_SCORE);
  if (blocking) return 'blocked';
  return result.flagged ? 'pending_review' : 'approved';
}

type Sleep = (ms: number) => Promise<void>;
const defaultSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Fail-closed moderation: nothing is approved without a successful check. Provider outage or a
 * missing key ends in pending_review (admin queue), never in approved.
 */
export function createModerationService(
  provider: ModerationProvider | null,
  sleep: Sleep = defaultSleep,
): ModerationService {
  async function run(input: Parameters<ModerationProvider['moderate']>[0]): Promise<ModerationOutcome> {
    if (!provider) {
      return {
        decision: 'pending_review', provider: 'unavailable', flagged: false, categories: [], scores: null,
        error: 'Moderation provider not configured', attempts: 0,
      };
    }

    let lastError = 'Moderation failed';
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      try {
        const result = await provider.moderate(input);
        return {
          decision: decide(result),
          provider: provider.name,
          flagged: result.flagged,
          categories: result.categories,
          scores: result.scores,
          error: null,
          attempts: attempt,
        };
      } catch (error) {
        const retryable = error instanceof ModerationProviderError ? error.retryable : true;
        lastError = error instanceof ModerationProviderError ? error.message : 'Moderation failed';
        if (!retryable || attempt === MAX_ATTEMPTS) {
          return {
            decision: 'pending_review', provider: provider.name, flagged: false, categories: [], scores: null,
            error: lastError, attempts: attempt,
          };
        }
        await sleep(RETRY_DELAYS_MS[attempt - 1] ?? 3000);
      }
    }

    // Unreachable; keeps the compiler and the fail-closed promise explicit.
    return {
      decision: 'pending_review', provider: provider.name, flagged: false, categories: [], scores: null,
      error: lastError, attempts: MAX_ATTEMPTS,
    };
  }

  return {
    moderateImage: (url) => run({ kind: 'image', url }),

    async moderateText(text) {
      const hits = findBlockedTerms(text);
      if (hits.length > 0) {
        return {
          decision: 'pending_review', provider: 'word_filter', flagged: true, categories: ['word_filter'], scores: null,
          error: null, attempts: 0,
        };
      }
      return run({ kind: 'text', text });
    },
  };
}

let cachedService: ModerationService | null = null;

export function getConfiguredModerationService(): ModerationService {
  if (!cachedService) {
    const apiKey = config.OPENAI_API_KEY ?? '';
    cachedService = createModerationService(apiKey
      ? createOpenAiModerationProvider({ apiKey, model: config.OPENAI_MODERATION_MODEL })
      : null);
  }
  return cachedService;
}
