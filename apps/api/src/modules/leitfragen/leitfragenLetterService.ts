import { z } from 'zod';
import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import {
  createLeitfragenLetterRepository,
  type LeitfragenLetterRepository,
  type LeitfragenLetterRow,
} from './leitfragenLetterRepository.js';
import { createLeitfragenRepository, type LeitfragenRepository } from './leitfragenRepository.js';
import { LEITFRAGEN_AREAS } from './leitfragenQuestions.js';

export const LEITFRAGEN_LETTER_MAX_LENGTH = 10_000;
export const LEITFRAGEN_LETTER_MIN_LEAD_MS = 60_000;
export const LEITFRAGEN_LETTER_MAX_LEAD_MS = 5 * 366 * 24 * 60 * 60_000;

export const createLetterSchema = z.object({
  client_letter_id: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  body: z.string().trim().min(1).max(LEITFRAGEN_LETTER_MAX_LENGTH),
  deliver_at: z.string().datetime({ offset: true }),
}).strict();

const letterParamsSchema = z.object({ letterId: z.string().uuid() }).strict();

export type LeitfragenLetterView = {
  id: string;
  client_letter_id: string;
  deliver_at: string;
  opened_at: string | null;
  created_at: string;
  sealed: boolean;
  /** Only present once the letter has arrived. */
  body: string | null;
};

function toView(row: LeitfragenLetterRow): LeitfragenLetterView {
  return {
    id: row.id,
    client_letter_id: row.client_letter_id,
    deliver_at: row.deliver_at,
    opened_at: row.opened_at,
    created_at: row.created_at,
    sealed: row.body === null,
    body: row.body,
  };
}

const letterNotFound = () => new AppError(404, 'LEITFRAGEN_LETTER_NOT_FOUND', 'Letter was not found.');

export type LeitfragenLetterService = ReturnType<typeof createLeitfragenLetterService>;

export function createLeitfragenLetterService(
  letters: LeitfragenLetterRepository = createLeitfragenLetterRepository(),
  answers: Pick<LeitfragenRepository, 'list'> = createLeitfragenRepository(),
  now: () => number = Date.now,
) {
  /** The letter is the end of the journey: every question of every area needs an answer. */
  async function requireAllAnswered(userId: string) {
    const rows = await answers.list(userId);
    const answered = new Set(rows.filter((row) => row.answer.trim().length > 0).map((row) => row.question_key));
    const complete = LEITFRAGEN_AREAS.every((area) => area.questions.every((question) => answered.has(question.key)));
    if (!complete) {
      throw new AppError(409, 'LEITFRAGEN_NOT_COMPLETED', 'All Leitfragen must be answered before writing a letter.');
    }
  }

  return {
    async list(user: AuthUser) {
      const rows = await letters.list(user.id);
      return { letters: rows.map(toView) };
    },

    async create(user: AuthUser, bodyValue: unknown) {
      const input = createLetterSchema.parse(bodyValue);
      const lead = Date.parse(input.deliver_at) - now();
      if (lead < LEITFRAGEN_LETTER_MIN_LEAD_MS || lead > LEITFRAGEN_LETTER_MAX_LEAD_MS) {
        throw new AppError(400, 'BAD_REQUEST', 'The delivery date must be between one minute and five years from now.');
      }

      await requireAllAnswered(user.id);

      const result = await letters.create(user.id, {
        clientLetterId: input.client_letter_id,
        body: input.body,
        deliverAt: new Date(input.deliver_at).toISOString(),
      });
      if (result.status === 'already_sealed') {
        throw new AppError(409, 'LEITFRAGEN_LETTER_ALREADY_SEALED', 'There is already a sealed letter.');
      }
      return { created: result.status === 'created', letter: toView(result.letter) };
    },

    async open(user: AuthUser, paramsValue: unknown) {
      const { letterId } = letterParamsSchema.parse(paramsValue);
      const row = await letters.open(user.id, letterId);
      if (!row) throw letterNotFound();
      return { letter: toView(row) };
    },

    async remove(user: AuthUser, paramsValue: unknown) {
      const { letterId } = letterParamsSchema.parse(paramsValue);
      if (!(await letters.remove(user.id, letterId))) throw letterNotFound();
    },
  };
}
