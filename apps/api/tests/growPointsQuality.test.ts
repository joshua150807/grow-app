import { describe, expect, it, vi } from 'vitest';
import { evaluateAnswerByRules, similarity } from '../src/modules/growPoints/quality/ruleBasedEvaluator.js';
import { createAnswerQualityEvaluator } from '../src/modules/growPoints/quality/index.js';
import { createAiAnswerClassifier, type MessagesClient } from '../src/modules/growPoints/quality/aiEvaluator.js';
import type { AnswerQualityInput } from '../src/modules/growPoints/quality/answerQualityEvaluator.js';

const QUESTION = 'Was soll dein Körper außergewöhnlich gut können?';
const GENUINE = 'Ich möchte einen Marathon unter vier Stunden laufen und dabei noch genug Energie haben, um mit meinen Kindern zu spielen.';

const leitfrage = (answer: string, extra: Partial<AnswerQualityInput> = {}): AnswerQualityInput => ({
  kind: 'leitfragen', answer, questionText: QUESTION, ...extra,
});

describe('rule-based answer quality', () => {
  it('approves a genuine answer', () => {
    expect(evaluateAnswerByRules(leitfrage(GENUINE))).toMatchObject({ verdict: 'approve', source: 'rules' });
  });

  it.each([
    ['1', 'too_short'],
    ['.', 'too_short'],
    ['ja', 'too_short'],
    ['Gut. Fit. Stark.', 'too_short'],
    ['aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa bbbbbbbb cccc dddd eeee ffff gggg', 'repeated_characters'],
    ['1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1', 'not_enough_letters'],
    ['gut gut gut gut gut gut gut gut gut gut gut gut gut gut gut', 'repetitive_words'],
    ['asdf jklö qwer tzui yxcv bnmq wert sdfg hjkl', 'keyboard_mash'],
    ['sdfghjk wrtzpls qwrtzpk ghjklmn xcvbnmr tzwrtpq ghjkfdl', 'keyboard_mash'],
  ])('rejects %j as %s', (answer, reason) => {
    expect(evaluateAnswerByRules(leitfrage(answer))).toMatchObject({ verdict: 'reject', reasons: [reason] });
  });

  it('rejects a copy of the question', () => {
    const result = evaluateAnswerByRules(leitfrage('Was soll dein Körper außergewöhnlich gut können? Das soll er können.'));
    expect(result).toMatchObject({ verdict: 'reject', reasons: ['copy_of_question'] });
  });

  it('rejects the same text pasted into several answers', () => {
    const result = evaluateAnswerByRules(leitfrage(GENUINE, { otherAnswers: [`${GENUINE} `, 'Etwas ganz anderes.'] }));
    expect(result).toMatchObject({ verdict: 'reject', reasons: ['duplicate_answer'] });
  });

  it('uses the lower thresholds for feedback', () => {
    expect(evaluateAnswerByRules({ kind: 'feedback', answer: 'Der Feed lädt bei mir sehr langsam.' }).verdict).toBe('approve');
    expect(evaluateAnswerByRules({ kind: 'feedback', answer: 'super app' }).verdict).toBe('reject');
  });

  it('computes trigram similarity', () => {
    expect(similarity('Hallo Welt', 'Hallo Welt')).toBe(1);
    expect(similarity('Hallo Welt', 'Ganz anders formuliert')).toBeLessThan(0.2);
  });
});

describe('answer quality evaluator with optional AI', () => {
  // Borderline: real words but very low variety and short words -> "uncertain".
  const uncertain = leitfrage('ich will das so und so und das ist so und so gut ich will das ja so');

  it('treats the borderline example as uncertain by rules', () => {
    expect(evaluateAnswerByRules(uncertain).verdict).toBe('uncertain');
  });

  it('approves uncertain answers when the AI is off (fallback)', async () => {
    const evaluator = createAnswerQualityEvaluator({ ai: null });
    expect(await evaluator.evaluate(uncertain)).toMatchObject({ verdict: 'approve', source: 'fallback' });
  });

  it('never calls the AI for clear cases', async () => {
    const ai = { classify: vi.fn() };
    const evaluator = createAnswerQualityEvaluator({ ai });
    await evaluator.evaluate(leitfrage(GENUINE));
    await evaluator.evaluate(leitfrage('1'));
    expect(ai.classify).not.toHaveBeenCalled();
  });

  it('asks the AI for uncertain answers and uses its verdict', async () => {
    const ai = { classify: vi.fn(async () => ({ verdict: 'reject' as const, score: 0.1, reasons: ['ai:Wortsalat'], source: 'ai' as const })) };
    const evaluator = createAnswerQualityEvaluator({ ai });
    expect(await evaluator.evaluate(uncertain)).toMatchObject({ verdict: 'reject', source: 'ai' });
    expect(ai.classify).toHaveBeenCalledTimes(1);
  });

  it('falls back to approve when the AI fails', async () => {
    const ai = { classify: vi.fn(async () => { throw new Error('timeout'); }) };
    const warn = vi.fn();
    const evaluator = createAnswerQualityEvaluator({ ai, warn });
    expect(await evaluator.evaluate(uncertain)).toMatchObject({ verdict: 'approve', source: 'fallback' });
    expect(warn).toHaveBeenCalled();
  });

  it('respects the daily AI budget', async () => {
    const ai = { classify: vi.fn(async () => ({ verdict: 'approve' as const, score: 0.9, reasons: [], source: 'ai' as const })) };
    const evaluator = createAnswerQualityEvaluator({ ai, aiDailyLimit: 2, now: () => new Date('2026-12-07T10:00:00Z') });
    for (let index = 0; index < 4; index += 1) await evaluator.evaluate(uncertain);
    expect(ai.classify).toHaveBeenCalledTimes(2);
  });
});

describe('AI answer classifier', () => {
  function stubClient(response: unknown) {
    const create = vi.fn(async () => response);
    return { client: { messages: { create } } as unknown as MessagesClient, create };
  }

  it('sends only the question and answer and parses the structured verdict', async () => {
    const { client, create } = stubClient({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: '{"verdict":"reject","reason":"Wortsalat"}' }],
    });
    const classifier = createAiAnswerClassifier({ client, model: 'claude-haiku-5-5' });
    const result = await classifier.classify(leitfrage('irgendwas'));

    expect(result).toMatchObject({ verdict: 'reject', source: 'ai' });
    const request = (create.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(request.model).toBe('claude-haiku-5-5');
    expect(request.output_config).toMatchObject({ format: { type: 'json_schema' } });
    expect(JSON.stringify(request.messages)).toContain(QUESTION);
  });

  it('throws on refusals or malformed output so the caller falls back', async () => {
    const refused = createAiAnswerClassifier({ client: stubClient({ stop_reason: 'refusal', content: [] }).client, model: 'm' });
    await expect(refused.classify(leitfrage('x'))).rejects.toThrow();
    const malformed = createAiAnswerClassifier({
      client: stubClient({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"verdict":"maybe"}' }] }).client,
      model: 'm',
    });
    await expect(malformed.classify(leitfrage('x'))).rejects.toThrow();
  });
});
