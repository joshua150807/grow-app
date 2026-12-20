import { z } from 'zod';
import type { MentorActionContext, MentorActionDefinition } from '../actions/mentorActionRegistry.js';
import {
  LEITFRAGEN_AREAS,
  findLeitfragenQuestion,
} from '../../leitfragen/leitfragenQuestions.js';
import { createLeitfragenRepository } from '../../leitfragen/leitfragenRepository.js';
import { MAX_LEITFRAGEN_ANSWER_LENGTH } from '../../leitfragen/leitfragenService.js';
import { targetNotFound, type Queryable } from './toolShared.js';

const READ_ANSWER_MAX = 2000;

/**
 * Leitfragen for the mentor, based on the backend's own areas and questions.
 *
 * Answers saved by the mentor go through the Leitfragen repository but NOT
 * through LeitfragenService.saveAnswer: an answer worked out with the AI must
 * not earn Grow Points. The quality verdict stays empty, so a later edit by the
 * user in the app is evaluated (and rewarded) normally.
 */
export function createLeitfragenActions(db: () => Queryable, _context: MentorActionContext): MentorActionDefinition[] {
  const repository = () => createLeitfragenRepository(db());

  const answerSchema = z.object({
    question_key: z.string().min(1).max(64),
    answer: z
      .string()
      .transform((value) => value.normalize('NFC').trim())
      .pipe(z.string().min(1).max(MAX_LEITFRAGEN_ANSWER_LENGTH)),
  }).strict();

  return [
    {
      type: 'leitfragen.list',
      kind: 'read',
      description: "Read the user's guiding questions (Leitfragen) grouped by life area (e.g. body, lifestyle, career) with their answers. Very useful for goals and long-term coaching.",
      inputSchema: z.object({}).strict(),
      jsonSchema: { type: 'object', properties: {}, additionalProperties: false },
      summarize: () => 'Leitfragen lesen',
      async execute(userId) {
        const rows = await repository().list(userId);
        const answers = new Map(rows.map((row) => [row.question_key, row]));
        return {
          data: {
            areas: LEITFRAGEN_AREAS.map((area) => ({
              key: area.key,
              title: area.title,
              questions: area.questions.map((question) => {
                const answer = answers.get(question.key)?.answer.trim() || null;
                return {
                  key: question.key,
                  question: question.title,
                  answer: answer && answer.length > READ_ANSWER_MAX ? `${answer.slice(0, READ_ANSWER_MAX)}…` : answer,
                };
              }),
            })),
          },
        };
      },
    },
    {
      type: 'leitfrage.answer',
      kind: 'write',
      description: "Propose saving the user's answer to one guiding question, e.g. after working it out together. Use the user's own words. Replaces an existing answer, so check leitfragen.list first and build on it. Use question keys from leitfragen.list.",
      inputSchema: answerSchema,
      jsonSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['question_key', 'answer'],
        properties: {
          question_key: { type: 'string', description: 'key from leitfragen.list' },
          answer: { type: 'string', maxLength: MAX_LEITFRAGEN_ANSWER_LENGTH },
        },
      },
      async summarize(input: z.infer<typeof answerSchema>, userId) {
        const question = findLeitfragenQuestion(input.question_key);
        if (!question) throw targetNotFound('Leitfrage');
        const existing = (await repository().list(userId)).find((row) => row.question_key === input.question_key);
        const replaces = Boolean(existing?.answer.trim());
        return `Leitfrage „${question.title}“ ${replaces ? 'neu beantworten (ersetzt deine bisherige Antwort)' : 'beantworten'}`;
      },
      async execute(userId, input: z.infer<typeof answerSchema>) {
        if (!findLeitfragenQuestion(input.question_key)) throw targetNotFound('Leitfrage');
        await repository().upsert(userId, input.question_key, input.answer);
        return { resultRef: { question_key: input.question_key } };
      },
    },
  ];
}
