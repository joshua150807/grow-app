import { config } from '../../../config/index.js';
import type { AnswerQualityEvaluator, AnswerQualityResult } from './answerQualityEvaluator.js';
import { createAiAnswerClassifier, createAnthropicClient, type AiAnswerClassifier } from './aiEvaluator.js';
import { evaluateAnswerByRules } from './ruleBasedEvaluator.js';

export type { AnswerQualityEvaluator, AnswerQualityInput, AnswerQualityResult } from './answerQualityEvaluator.js';
export { evaluateAnswerByRules } from './ruleBasedEvaluator.js';

type Warn = (context: Record<string, unknown>, message: string) => void;

export type AnswerQualityEvaluatorOptions = {
  /** Present only when the AI check is enabled and configured. */
  ai?: AiAnswerClassifier | null;
  /** Maximum AI calls per process and UTC day (cost cap). */
  aiDailyLimit?: number;
  now?: () => Date;
  warn?: Warn;
};

/**
 * Rules first (free). Only answers the rules call "uncertain" go to the AI, if enabled and within budget.
 * If the AI is off, over budget or fails, "uncertain" is approved: honest users are never punished for an
 * outage, and the per-action daily limits cap what a cheater could gain.
 */
export function createAnswerQualityEvaluator({
  ai = null,
  aiDailyLimit = 500,
  now = () => new Date(),
  warn = (context, message) => console.warn(message, context),
}: AnswerQualityEvaluatorOptions = {}): AnswerQualityEvaluator {
  let budgetDay = '';
  let usedToday = 0;

  function takeBudget(): boolean {
    const day = now().toISOString().slice(0, 10);
    if (day !== budgetDay) {
      budgetDay = day;
      usedToday = 0;
    }
    if (usedToday >= aiDailyLimit) return false;
    usedToday += 1;
    return true;
  }

  return {
    async evaluate(input) {
      const ruleResult = evaluateAnswerByRules(input);
      if (ruleResult.verdict !== 'uncertain') return ruleResult;

      const fallback: AnswerQualityResult = { ...ruleResult, verdict: 'approve', source: 'fallback' };
      if (!ai || !takeBudget()) return fallback;

      try {
        const aiResult = await ai.classify(input);
        return { ...aiResult, reasons: [...ruleResult.reasons, ...aiResult.reasons] };
      } catch (error) {
        warn({ err: error instanceof Error ? error.message : String(error) }, 'Grow Points AI quality check failed, using fallback.');
        return fallback;
      }
    },
  };
}

/** Evaluator configured from the environment (AI only when GROW_POINTS_AI_ENABLED=true and a key is set). */
export function createConfiguredAnswerQualityEvaluator(): AnswerQualityEvaluator {
  const aiEnabled = config.GROW_POINTS_AI_ENABLED && Boolean(config.ANTHROPIC_API_KEY);
  return createAnswerQualityEvaluator({
    ai: aiEnabled
      ? createAiAnswerClassifier({ client: createAnthropicClient(config.ANTHROPIC_API_KEY!), model: config.GROW_POINTS_AI_MODEL })
      : null,
    aiDailyLimit: config.GROW_POINTS_AI_DAILY_LIMIT,
  });
}
