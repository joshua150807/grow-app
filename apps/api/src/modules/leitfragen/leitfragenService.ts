import { z } from 'zod';
import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import { LEITFRAGEN } from '../growPoints/growPointRules.js';
import { createGrowPointsService, type GrowPointsService } from '../growPoints/growPointsService.js';
import type { GrowPointsAward } from '../growPoints/growPointsSchemas.js';
import { evaluateAnswerByRules } from '../growPoints/quality/index.js';
import { createLeitfragenRepository, type LeitfragenAnswerRow, type LeitfragenRepository } from './leitfragenRepository.js';
import { findLeitfragenArea, findLeitfragenQuestion, RELAXED_LENGTH_QUESTIONS } from './leitfragenQuestions.js';

export const MAX_LEITFRAGEN_ANSWER_LENGTH = 4000;

const paramsSchema = z.object({ questionKey: z.string().regex(/^[a-z]+_q\d{1,2}$/) }).strict();
const bodySchema = z.object({ answer: z.string().max(MAX_LEITFRAGEN_ANSWER_LENGTH) }).strict();

const NOT_AWARDED: GrowPointsAward = { awarded: false, points: 0, reason: 'empty', hint: null };

function publicRow(row: LeitfragenAnswerRow) {
  return {
    id: row.id,
    question_key: row.question_key,
    answer: row.answer,
    created_at: row.created_at,
    updated_at: row.updated_at,
    quality_status: row.quality_status,
    awarded: row.awarded_at !== null,
  };
}

export type LeitfragenService = ReturnType<typeof createLeitfragenService>;

export function createLeitfragenService(
  repository: LeitfragenRepository = createLeitfragenRepository(),
  growPoints: GrowPointsService = createGrowPointsService(),
) {
  /** Area bonus once every question of the area has an approved answer (legacy answers are checked lazily). */
  async function maybeAwardArea(userId: string, areaKey: string, answers: LeitfragenAnswerRow[]): Promise<GrowPointsAward | null> {
    const area = findLeitfragenArea(areaKey);
    if (!area) return null;
    const byKey = new Map(answers.map((row) => [row.question_key, row]));
    for (const question of area.questions) {
      const row = byKey.get(question.key);
      if (!row || row.answer.trim().length === 0) return null;
      if (row.quality_status === 'rejected') return null;
      if (row.quality_status === null) {
        // Answers saved by old app builds have no verdict yet: rules only (free), no answer points.
        const verdict = evaluateAnswerByRules({
          kind: 'leitfragen',
          answer: row.answer,
          questionText: question.title,
          relaxedLength: RELAXED_LENGTH_QUESTIONS.has(question.key),
          otherAnswers: answers.filter((other) => other.question_key !== row.question_key).map((other) => other.answer),
        });
        const status = verdict.verdict === 'reject' ? 'rejected' : 'approved';
        await repository.setQuality(userId, row.question_key, status, verdict.reasons.join(',') || null);
        if (status === 'rejected') return null;
      }
    }
    if (await growPoints.hasAward(`leitfragen_area_completed:${userId}:${areaKey}`)) return null;
    return growPoints.awardLeitfragenArea(userId, areaKey);
  }

  return {
    async list(user: AuthUser) {
      const rows = await repository.list(user.id);
      return { answers: rows.map(publicRow) };
    },

    async saveAnswer(user: AuthUser, paramsValue: unknown, bodyValue: unknown) {
      const { questionKey } = paramsSchema.parse(paramsValue);
      const { answer } = bodySchema.parse(bodyValue);
      const question = findLeitfragenQuestion(questionKey);
      if (!question) {
        throw new AppError(404, 'LEITFRAGEN_QUESTION_NOT_FOUND', 'Leitfrage was not found.');
      }

      let row = await repository.upsert(user.id, questionKey, answer);
      if (answer.trim().length === 0) {
        return { answer: publicRow(row), growPoints: NOT_AWARDED, areaBonus: null };
      }
      if (row.awarded_at !== null) {
        return { answer: publicRow(row), growPoints: { awarded: false, points: 0, reason: 'duplicate', hint: null }, areaBonus: null };
      }

      let growPointsResult: GrowPointsAward;
      let areaBonus: GrowPointsAward | null = null;
      try {
        const allAnswers = await repository.list(user.id);
        const quality = await growPoints.qualityEvaluator.evaluate({
          kind: 'leitfragen',
          answer,
          questionText: question.title,
          relaxedLength: RELAXED_LENGTH_QUESTIONS.has(questionKey),
          otherAnswers: allAnswers.filter((other) => other.question_key !== questionKey).map((other) => other.answer),
        });

        if (quality.verdict === 'reject') {
          await repository.setQuality(user.id, questionKey, 'rejected', quality.reasons.join(',') || null);
          const reason = quality.source === 'ai' ? 'ai_rejected' : quality.reasons[0] ?? 'rejected';
          growPointsResult = await growPoints.recordRejection(user.id, 'leitfragen_answer', reason, { questionKey });
          row = { ...row, quality_status: 'rejected' };
        } else {
          await repository.setQuality(user.id, questionKey, 'approved', quality.reasons.join(',') || null);
          row = { ...row, quality_status: 'approved' };
          growPointsResult = await growPoints.awardLeitfragenAnswer(user.id, questionKey, LEITFRAGEN.minAnswerGapSeconds);
          if (growPointsResult.awarded) {
            await repository.markAwarded(user.id, questionKey);
            row = { ...row, awarded_at: new Date().toISOString() };
          }
          const refreshed = allAnswers.map((other) => (other.question_key === questionKey ? row : other));
          if (!refreshed.some((other) => other.question_key === questionKey)) refreshed.push(row);
          areaBonus = await maybeAwardArea(user.id, question.areaKey, refreshed);
        }
      } catch (error) {
        // Saving the answer must never fail because of the reward path.
        console.warn('Leitfragen Grow Points evaluation failed.', { err: error instanceof Error ? error.message : String(error) });
        growPointsResult = { awarded: false, points: 0, reason: 'error', hint: null };
      }

      return { answer: publicRow(row), growPoints: growPointsResult, areaBonus };
    },
  };
}
