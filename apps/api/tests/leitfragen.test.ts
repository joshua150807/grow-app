import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { createGrowPointsService } from '../src/modules/growPoints/growPointsService.js';
import type { GrowPointsRepository } from '../src/modules/growPoints/growPointsRepository.js';
import { createAnswerQualityEvaluator } from '../src/modules/growPoints/quality/index.js';
import { createLeitfragenService } from '../src/modules/leitfragen/leitfragenService.js';
import type { LeitfragenAnswerRow, LeitfragenRepository } from '../src/modules/leitfragen/leitfragenRepository.js';
import { LEITFRAGEN_AREAS } from '../src/modules/leitfragen/leitfragenQuestions.js';

const user = { id: '11111111-1111-4111-8111-111111111111', email: 'grower@example.com', role: 'authenticated' };
const authTokenVerifier: AuthTokenVerifier = async (token) => (token === 'valid-token' ? user : null);
const headers = { authorization: 'Bearer valid-token' };

const GENUINE = [
  'Ich möchte einen Marathon unter vier Stunden laufen und danach noch mit meinen Kindern spielen.',
  'Mit achtzig Jahren will ich noch wandern, schwimmen und jeden Morgen ohne Schmerzen aufstehen.',
  'Einmal den Kilimandscharo besteigen und dabei die ganze Zeit fit und gesund bleiben.',
  'Mein Körper soll stark, beweglich und ausdauernd sein, damit ich jeden Sport ausprobieren kann.',
];

function memoryRepository(initial: LeitfragenAnswerRow[] = []) {
  const rows = new Map(initial.map((row) => [row.question_key, { ...row }]));
  const repository: LeitfragenRepository = {
    list: vi.fn(async () => [...rows.values()]),
    upsert: vi.fn(async (_userId, questionKey, answer) => {
      const existing = rows.get(questionKey);
      const now = new Date().toISOString();
      const row: LeitfragenAnswerRow = existing
        ? {
          ...existing,
          answer,
          updated_at: now,
          quality_status: existing.awarded_at ? existing.quality_status : existing.answer !== answer ? null : existing.quality_status,
        }
        : { id: `id-${questionKey}`, question_key: questionKey, answer, created_at: now, updated_at: now, quality_status: null, awarded_at: null };
      rows.set(questionKey, row);
      return { ...row };
    }),
    setQuality: vi.fn(async (_userId, questionKey, status) => {
      const row = rows.get(questionKey);
      if (row) row.quality_status = status;
    }),
    markAwarded: vi.fn(async (_userId, questionKey) => {
      const row = rows.get(questionKey);
      if (row) row.awarded_at = row.awarded_at ?? new Date().toISOString();
    }),
  };
  return { repository, rows };
}

function pointsRepository() {
  const keys = new Set<string>();
  const repository: GrowPointsRepository = {
    grant: vi.fn(async (input) => {
      if (keys.has(input.idempotencyKey)) return { awarded: false, points: 0, status: 'duplicate' as const };
      keys.add(input.idempotencyKey);
      return { awarded: true, points: input.points, status: 'granted' as const };
    }),
    awardVideo: vi.fn(),
    findRewardableFeedback: vi.fn(),
    lastAwardAt: vi.fn(async () => null),
    hasAward: vi.fn(async (key: string) => keys.has(key)),
    recordRejection: vi.fn(async () => undefined),
    getWallet: vi.fn(),
    convert: vi.fn(),
  };
  return repository;
}

function setup(initial: LeitfragenAnswerRow[] = []) {
  const { repository, rows } = memoryRepository(initial);
  const points = pointsRepository();
  const growPoints = createGrowPointsService(points, {
    enabled: true, qualityEvaluator: createAnswerQualityEvaluator({ ai: null }), warn: () => undefined,
  });
  const app = buildApp({ authTokenVerifier, leitfragenService: createLeitfragenService(repository, growPoints) });
  const save = (questionKey: string, answer: string) => app.inject({
    method: 'PUT', url: `/v1/leitfragen/answers/${questionKey}`, headers, payload: { answer },
  });
  return { app, rows, points, save };
}

describe('leitfragen routes', () => {
  it('requires auth', async () => {
    const { app } = setup();
    expect((await app.inject({ method: 'GET', url: '/v1/leitfragen/answers' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'PUT', url: '/v1/leitfragen/answers/body_q1', payload: { answer: 'x' } })).statusCode).toBe(401);
    await app.close();
  });

  it('saves a genuine answer and awards 3 points once', async () => {
    const { app, save, points } = setup();
    const first = await save('body_q1', GENUINE[0]!);
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({
      answer: { question_key: 'body_q1', answer: GENUINE[0], quality_status: 'approved', awarded: true },
      growPoints: { awarded: true, points: 3 },
      areaBonus: null,
    });

    const edited = await save('body_q1', `${GENUINE[0]} Und Klimmzüge.`);
    expect(edited.json().growPoints).toMatchObject({ awarded: false, reason: 'duplicate' });
    expect(points.grant).toHaveBeenCalledTimes(1);
    await app.close();
  });

  it('saves a low-effort answer but awards nothing and returns a hint', async () => {
    const { app, save, points, rows } = setup();
    const response = await save('body_q2', '1');
    expect(response.json()).toMatchObject({
      answer: { answer: '1', quality_status: 'rejected', awarded: false },
      growPoints: { awarded: false, reason: 'too_short' },
    });
    expect(response.json().growPoints.hint).toMatch(/ausführlicher/);
    expect(rows.get('body_q2')?.answer).toBe('1');
    expect(points.grant).not.toHaveBeenCalled();

    // Improving the answer later still earns the points.
    expect((await save('body_q2', GENUINE[1]!)).json().growPoints).toMatchObject({ awarded: true, points: 3 });
    await app.close();
  });

  it('rejects the same text pasted into several questions', async () => {
    const { app, save } = setup();
    await save('body_q1', GENUINE[0]!);
    const copy = await save('body_q2', GENUINE[0]!);
    expect(copy.json().growPoints).toMatchObject({ awarded: false, reason: 'duplicate_answer' });
    await app.close();
  });

  it('awards the area bonus once all questions of the area are approved', async () => {
    const { app, save } = setup();
    const area = LEITFRAGEN_AREAS.find((entry) => entry.key === 'body')!;
    let last;
    for (const [index, question] of area.questions.entries()) {
      last = await save(question.key, GENUINE[index]!);
    }
    expect(last!.json().areaBonus).toMatchObject({ awarded: true, points: 15 });
    await app.close();
  });

  it('counts legacy answers (no verdict yet) for the area bonus after a rules check', async () => {
    const legacy = (key: string, answer: string): LeitfragenAnswerRow => ({
      id: key, question_key: key, answer, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
      quality_status: null, awarded_at: null,
    });
    const { app, save } = setup([legacy('body_q1', GENUINE[0]!), legacy('body_q2', GENUINE[1]!), legacy('body_q3', GENUINE[2]!)]);
    const response = await save('body_q4', GENUINE[3]!);
    expect(response.json().areaBonus).toMatchObject({ awarded: true, points: 15 });
    await app.close();
  });

  it('awards nothing for an empty answer', async () => {
    const { app, save, points } = setup();
    expect((await save('body_q1', '   ')).json().growPoints).toMatchObject({ awarded: false, reason: 'empty' });
    expect(points.grant).not.toHaveBeenCalled();
    await app.close();
  });

  it('rejects unknown questions and oversized answers', async () => {
    const { app, save } = setup();
    expect((await save('body_q99', GENUINE[0]!)).statusCode).toBe(404);
    expect((await save('../etc', GENUINE[0]!)).statusCode).toBe(404);
    expect((await save('body_q1', 'x'.repeat(4001))).statusCode).toBe(400);
    await app.close();
  });

  it('lists the answers in the existing row shape', async () => {
    const { app, save } = setup();
    await save('body_q1', GENUINE[0]!);
    const response = await app.inject({ method: 'GET', url: '/v1/leitfragen/answers', headers });
    expect(response.json().answers[0]).toMatchObject({ question_key: 'body_q1', answer: GENUINE[0] });
    await app.close();
  });
});

describe('leitfragen catalog', () => {
  it('matches the question keys of the mobile app', async () => {
    const source = await readFile(new URL('../../mobile/features/tools/leitfragen/data/leitfragenAreas.js', import.meta.url), 'utf8');
    const areaKeys = [...source.matchAll(/^ {4}key: '([a-z]+)',$/gm)].map((match) => match[1]);
    expect(areaKeys).toEqual(LEITFRAGEN_AREAS.map((area) => area.key));
    const questionTitles = [...source.matchAll(/^ {8}title: /gm)].length;
    expect(questionTitles).toBe(LEITFRAGEN_AREAS.reduce((sum, area) => sum + area.questions.length, 0));
    for (const area of LEITFRAGEN_AREAS) {
      for (const question of area.questions) {
        expect(source, question.key).toContain(question.title.replace(/'/g, "\\'"));
      }
    }
  });
});
