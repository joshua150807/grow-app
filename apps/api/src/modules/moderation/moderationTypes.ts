export type ModerationDecision = 'approved' | 'pending_review' | 'blocked';
/** manual: no automatic check exists (videos), a person decides. */
export type ModerationProviderName = 'openai' | 'word_filter' | 'unavailable' | 'manual';

export type ModerationInput =
  | { kind: 'image'; url: string }
  | { kind: 'text'; text: string };

export type ProviderResult = {
  flagged: boolean;
  /** Names of the categories the provider flagged, e.g. "sexual/minors". */
  categories: string[];
  scores: Record<string, number>;
};

export type ModerationProvider = {
  name: 'openai';
  moderate(input: ModerationInput): Promise<ProviderResult>;
};

export type ModerationOutcome = {
  decision: ModerationDecision;
  provider: ModerationProviderName;
  flagged: boolean;
  categories: string[];
  scores: Record<string, number> | null;
  /** Why the check could not run (provider down, no key). Never contains content. */
  error: string | null;
  attempts: number;
};

/** Thrown by providers for failures worth retrying (rate limit, 5xx, network, timeout). */
export class ModerationProviderError extends Error {
  readonly retryable: boolean;

  constructor(message: string, retryable: boolean) {
    super(message);
    this.name = 'ModerationProviderError';
    this.retryable = retryable;
  }
}
