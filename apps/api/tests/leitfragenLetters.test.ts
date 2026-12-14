import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type {
  LeitfragenLetterRepository,
  LeitfragenLetterRow,
} from '../src/modules/leitfragen/leitfragenLetterRepository.js';
import { createLeitfragenLetterService } from '../src/modules/leitfragen/leitfragenLetterService.js';
import type { LeitfragenAnswerRow } from '../src/modules/leitfragen/leitfragenRepository.js';
import { LEITFRAGEN_AREAS } from '../src/modules/leitfragen/leitfragenQuestions.js';

const owner = { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.com', role: 'authenticated' };
const other = { id: '22222222-2222-4222-8222-222222222222', email: 'other@example.com', role: 'authenticated' };
const authTokenVerifier: AuthTokenVerifier = async (token) => {
  if (token === 'owner-token') return owner;
  if (token === 'other-token') return other;
  return null;
};
const ownerHeaders = { authorization: 'Bearer owner-token' };
const otherHeaders = { authorization: 'Bearer other-token' };

const NOW = Date.parse('2026-12-13T12:00:00.000Z');
const DAY = 24 * 60 * 60_000;
const inDays = (days: number) => new Date(NOW + days * DAY).toISOString();

function allAnswers(): LeitfragenAnswerRow[] {
  return LEITFRAGEN_AREAS.flatMap((area) => area.questions.map((question) => ({
    id: `id-${question.key}`,
    question_key: question.key,
    answer: 'Eine ehrliche Antwort.',
    created_at: new Date(NOW).toISOString(),
    updated_at: new Date(NOW).toISOString(),
    quality_status: 'approved' as const,
    awarded_at: null,
  })));
}

type StoredLetter = { userId: string; row: Omit<LeitfragenLetterRow, 'body'>; body: string };

// Mirrors the SQL: the body is only returned once deliver_at has passed (clock = clock()).
function memoryLetters(clock: () => number) {
  const letters: StoredLetter[] = [];
  let nextId = 1;
  const view = (letter: StoredLetter): LeitfragenLetterRow => ({
    ...letter.row,
    body: Date.parse(letter.row.deliver_at) <= clock() ? letter.body : null,
  });

  const repository: LeitfragenLetterRepository = {
    list: vi.fn(async (userId) => letters.filter((letter) => letter.userId === userId).map(view)),
    create: vi.fn(async (userId, input) => {
      const existing = letters.find((letter) => letter.userId === userId && letter.row.client_letter_id === input.clientLetterId);
      if (existing) return { status: 'existing' as const, letter: view(existing) };
      if (letters.some((letter) => letter.userId === userId && Date.parse(letter.row.deliver_at) > clock())) {
        return { status: 'already_sealed' as const };
      }
      const letter: StoredLetter = {
        userId,
        body: input.body,
        row: {
          id: `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`,
          client_letter_id: input.clientLetterId,
          deliver_at: input.deliverAt,
          opened_at: null,
          created_at: new Date(clock()).toISOString(),
        },
      };
      letters.push(letter);
      return { status: 'created' as const, letter: view(letter) };
    }),
    open: vi.fn(async (userId, letterId) => {
      const letter = letters.find((entry) => entry.userId === userId && entry.row.id === letterId);
      if (!letter || Date.parse(letter.row.deliver_at) > clock()) return null;
      letter.row.opened_at ??= new Date(clock()).toISOString();
      return view(letter);
    }),
    remove: vi.fn(async (userId, letterId) => {
      const index = letters.findIndex((entry) => entry.userId === userId && entry.row.id === letterId);
      if (index === -1) return false;
      letters.splice(index, 1);
      return true;
    }),
  };
  return { repository, letters };
}

function setup({ answers = allAnswers() }: { answers?: LeitfragenAnswerRow[] } = {}) {
  let now = NOW;
  const clock = () => now;
  const { repository, letters } = memoryLetters(clock);
  const answerRepository = { list: vi.fn(async () => answers) };
  const app = buildApp({
    authTokenVerifier,
    leitfragenLetterService: createLeitfragenLetterService(repository, answerRepository, clock),
  });
  const create = (payload: Record<string, unknown>, headers = ownerHeaders) => app.inject({
    method: 'POST', url: '/v1/leitfragen/letters', headers, payload,
  });
  return {
    app, repository, letters, create,
    advance(ms: number) { now += ms; },
  };
}

const validLetter = (overrides: Record<string, unknown> = {}) => ({
  client_letter_id: 'letter-abc12345',
  body: 'Liebes zukünftiges Ich, hast du den Marathon geschafft?',
  deliver_at: inDays(90),
  ...overrides,
});

describe('Leitfragen letters API', () => {
  it('requires authentication on every route', async () => {
    const { app } = setup();
    const id = '00000000-0000-4000-8000-000000000001';
    const responses = await Promise.all([
      app.inject({ method: 'GET', url: '/v1/leitfragen/letters' }),
      app.inject({ method: 'POST', url: '/v1/leitfragen/letters', payload: validLetter() }),
      app.inject({ method: 'POST', url: `/v1/leitfragen/letters/${id}/open` }),
      app.inject({ method: 'DELETE', url: `/v1/leitfragen/letters/${id}` }),
    ]);
    expect(responses.map((response) => response.statusCode)).toEqual([401, 401, 401, 401]);
    await app.close();
  });

  it('seals a new letter: the body is not returned before the delivery date', async () => {
    const { app, create } = setup();
    const response = await create(validLetter());
    expect(response.statusCode).toBe(201);
    expect(response.json().letter).toMatchObject({ sealed: true, body: null, deliver_at: inDays(90) });

    const list = await app.inject({ method: 'GET', url: '/v1/leitfragen/letters', headers: ownerHeaders });
    expect(list.json().letters).toHaveLength(1);
    expect(list.json().letters[0]).toMatchObject({ sealed: true, body: null });
    expect(JSON.stringify(list.json())).not.toContain('Marathon');

    const open = await app.inject({ method: 'POST', url: `/v1/leitfragen/letters/${response.json().letter.id}/open`, headers: ownerHeaders });
    expect(open.statusCode).toBe(404);
    expect(open.body).not.toContain('Marathon');
    await app.close();
  });

  it('delivers the letter after the date and records the first opening', async () => {
    const { app, create, advance } = setup();
    const { letter } = (await create(validLetter())).json();
    advance(91 * DAY);

    const list = await app.inject({ method: 'GET', url: '/v1/leitfragen/letters', headers: ownerHeaders });
    expect(list.json().letters[0]).toMatchObject({ sealed: false, opened_at: null });

    const open = await app.inject({ method: 'POST', url: `/v1/leitfragen/letters/${letter.id}/open`, headers: ownerHeaders });
    expect(open.statusCode).toBe(200);
    expect(open.json().letter).toMatchObject({ sealed: false, body: validLetter().body });
    expect(open.json().letter.opened_at).not.toBeNull();
    await app.close();
  });

  it('keeps letters private to their owner', async () => {
    const { app, create, advance } = setup();
    const { letter } = (await create(validLetter())).json();
    advance(91 * DAY);

    const list = await app.inject({ method: 'GET', url: '/v1/leitfragen/letters', headers: otherHeaders });
    expect(list.json().letters).toEqual([]);
    const open = await app.inject({ method: 'POST', url: `/v1/leitfragen/letters/${letter.id}/open`, headers: otherHeaders });
    expect(open.statusCode).toBe(404);
    const remove = await app.inject({ method: 'DELETE', url: `/v1/leitfragen/letters/${letter.id}`, headers: otherHeaders });
    expect(remove.statusCode).toBe(404);
    await app.close();
  });

  it('allows only one sealed letter and is idempotent per client id', async () => {
    const { app, create } = setup();
    expect((await create(validLetter())).statusCode).toBe(201);

    const retry = await create(validLetter());
    expect(retry.statusCode).toBe(200);
    expect(retry.json().letter.sealed).toBe(true);

    const second = await create(validLetter({ client_letter_id: 'letter-second123' }));
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('LEITFRAGEN_LETTER_ALREADY_SEALED');
    await app.close();
  });

  it('allows a new letter once the previous one has arrived', async () => {
    const { app, create, advance } = setup();
    await create(validLetter({ deliver_at: inDays(1) }));
    advance(2 * DAY);
    const next = await create(validLetter({ client_letter_id: 'letter-second123', deliver_at: inDays(200) }));
    expect(next.statusCode).toBe(201);
    await app.close();
  });

  it('requires every Leitfrage to be answered', async () => {
    const answers = allAnswers();
    answers[answers.length - 1] = { ...answers[answers.length - 1], answer: '   ' };
    const { app, create, repository } = setup({ answers });
    const response = await create(validLetter());
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('LEITFRAGEN_NOT_COMPLETED');
    expect(repository.create).not.toHaveBeenCalled();
    await app.close();
  });

  it('validates body, client id and delivery date', async () => {
    const { app, create, repository } = setup();
    const cases = [
      validLetter({ body: '   ' }),
      validLetter({ body: 'x'.repeat(10_001) }),
      validLetter({ client_letter_id: 'bad id!' }),
      validLetter({ deliver_at: 'tomorrow' }),
      validLetter({ deliver_at: new Date(NOW - DAY).toISOString() }),
      validLetter({ deliver_at: inDays(6 * 366) }),
      validLetter({ extra: true }),
    ];
    for (const payload of cases) {
      const response = await create(payload);
      expect(response.statusCode, JSON.stringify(payload).slice(0, 80)).toBe(400);
    }
    expect(repository.create).not.toHaveBeenCalled();
    await app.close();
  });

  it('deletes a sealed letter', async () => {
    const { app, create, letters } = setup();
    const { letter } = (await create(validLetter())).json();
    const response = await app.inject({ method: 'DELETE', url: `/v1/leitfragen/letters/${letter.id}`, headers: ownerHeaders });
    expect(response.statusCode).toBe(204);
    expect(letters).toHaveLength(0);
    await app.close();
  });

  it('rejects malformed letter ids', async () => {
    const { app } = setup();
    const response = await app.inject({ method: 'POST', url: '/v1/leitfragen/letters/not-a-uuid/open', headers: ownerHeaders });
    expect(response.statusCode).toBe(400);
    await app.close();
  });
});

describe('Leitfragen letters migration', () => {
  const migrationUrl = new URL('../../../supabase/migrations/20270101120000_add_leitfragen_letters.sql', import.meta.url);

  it('is additive, backend-only and owner bound', async () => {
    const sql = (await readFile(migrationUrl, 'utf8')).toLowerCase();
    expect(sql).not.toMatch(/\bdrop\s+(table|column|constraint|policy|function)\b/);
    expect(sql).not.toMatch(/\balter\s+table\s+public\.(?!leitfragen_letters\b)/);
    expect(sql).toContain('references auth.users(id) on delete cascade');
    expect(sql).toContain('alter table public.leitfragen_letters enable row level security');
    expect(sql).not.toContain('create policy');
    expect(sql).toContain('revoke all on table public.leitfragen_letters from anon, authenticated');
    expect(sql).not.toMatch(/grant[^;]*to[^;]*\b(anon|authenticated)\b/);
  });
});
