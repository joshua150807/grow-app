import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createMentorActionService } from '../src/modules/mentor/actions/mentorActionService.js';
import { createMentorActionRegistry, type MentorActionDefinition } from '../src/modules/mentor/actions/mentorActionRegistry.js';
import type { MentorActionRepository } from '../src/modules/mentor/actions/mentorActionRepository.js';
import { buildMentorSystemPrompt } from '../src/modules/mentor/mentorPrompt.js';
import type { GenerateMentorReplyInput, MentorReplyEngine } from '../src/modules/mentor/mentorReplyEngine.js';
import type {
  MentorWeeklyReviewCandidate,
  MentorWeeklyReviewRepository,
  SaveMentorWeeklyReviewInput,
} from '../src/modules/mentor/weeklyReview/mentorWeeklyReviewRepository.js';
import {
  createMentorWeeklyReviewNotifier,
  createMentorWeeklyReviewService,
  weeklyReviewTitle,
} from '../src/modules/mentor/weeklyReview/mentorWeeklyReviewService.js';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';

// Sunday 20.12.2026, 18:05 in Berlin.
const SUNDAY_EVENING = new Date('2026-12-20T17:05:00Z');

const config = {
  MENTOR_QUOTA_TIME_ZONE: 'Europe/Berlin',
  MENTOR_WEEKLY_REVIEW_WEEKDAY: 7,
  MENTOR_WEEKLY_REVIEW_HOUR: 18,
  MENTOR_WEEKLY_REVIEW_BATCH: 20,
};

function candidate(userId: string, overrides: Partial<MentorWeeklyReviewCandidate> = {}): MentorWeeklyReviewCandidate {
  return { user_id: userId, memory_enabled: true, journal_access_enabled: false, notes_access_enabled: false, ...overrides };
}

function setup(options: {
  now?: Date;
  candidates?: MentorWeeklyReviewCandidate[];
  premium?: string[];
  engine?: MentorReplyEngine['generateReply'];
  claimed?: string[];
} = {}) {
  const claims = new Set<string>(options.claimed ?? []);
  const finished: Array<{ userId: string; status: string; code: string }> = [];
  const saved: SaveMentorWeeklyReviewInput[] = [];
  const repository: MentorWeeklyReviewRepository = {
    listCandidates: vi.fn(async () => options.candidates ?? [candidate(USER_A)]),
    claim: vi.fn(async (userId: string, weekStart: string) => {
      const key = `${userId}:${weekStart}`;
      if (claims.has(key) || claims.has(userId)) return false;
      claims.add(key);
      return true;
    }),
    finish: vi.fn(async (userId: string, _weekStart: string, status: 'skipped' | 'failed', code: string) => {
      finished.push({ userId, status, code });
    }),
    save: vi.fn(async (input: SaveMentorWeeklyReviewInput) => {
      saved.push(input);
      return `conversation-${input.userId}`;
    }),
  };
  const replies: GenerateMentorReplyInput[] = [];
  const replyEngine: MentorReplyEngine = {
    generateReply: options.engine ?? (async (input) => {
      replies.push(input);
      return {
        content: 'Starke Woche: 3 Einheiten.', promptVersion: 'mentor-test', provider: 'fake', model: 'fake',
        inputTokens: 100, outputTokens: 40, truncated: false, crisisSignal: false,
      };
    }),
  };
  const toolSessions: Array<{ userId: string; settings: unknown; options: unknown }> = [];
  const actionService = {
    hasTools: () => true,
    createToolSession: vi.fn((userId: string, settings: unknown, sessionOptions: unknown) => {
      toolSessions.push({ userId, settings, options: sessionOptions });
      return { tools: [], onToolCall: async () => ({ content: '' }), proposals: [] };
    }),
  };
  const memoryService = { forPrompt: vi.fn(async () => []) };
  const notify = vi.fn(async () => undefined);
  const service = createMentorWeeklyReviewService({
    repository,
    replyEngine,
    actionService: actionService as never,
    memoryService: memoryService as never,
    isPremium: async (userId) => (options.premium ?? [USER_A, USER_B]).includes(userId),
    notify,
    config,
    now: () => options.now ?? SUNDAY_EVENING,
  });
  return { service, repository, replies, finished, saved, notify, toolSessions, memoryService };
}

describe('mentor weekly review (P3)', () => {
  it('is only due on the configured weekday from the configured local hour', async () => {
    const saturday = setup({ now: new Date('2026-12-19T19:00:00Z') });
    expect(await saturday.service.tick()).toEqual({ due: false, created: 0, skipped: 0, failed: 0 });
    expect(saturday.repository.listCandidates).not.toHaveBeenCalled();

    // 17:59 in Berlin.
    expect((await setup({ now: new Date('2026-12-20T16:59:00Z') }).service.tick()).due).toBe(false);
    // 23:30 in Berlin is still Sunday; 00:30 on Monday is not.
    expect((await setup({ now: new Date('2026-12-20T22:30:00Z') }).service.tick()).due).toBe(true);
    expect((await setup({ now: new Date('2026-12-20T23:30:00Z') }).service.tick()).due).toBe(false);
  });

  it('writes a read-only review as a new chat and sends a push', async () => {
    const { service, repository, replies, saved, notify, toolSessions } = setup();
    expect(await service.tick()).toEqual({ due: true, created: 1, skipped: 0, failed: 0 });

    expect(repository.listCandidates).toHaveBeenCalledWith(expect.objectContaining({
      weekStart: '2026-12-14', consentVersion: 'v1', limit: 20,
      activeSince: new Date('2026-11-22T17:05:00Z'),
    }));
    expect(replies[0]).toMatchObject({ history: [], weeklyReview: true, timeZone: 'Europe/Berlin', persona: 'balanced' });
    expect(toolSessions[0]).toEqual({
      userId: USER_A,
      settings: { journal_access_enabled: false, notes_access_enabled: false },
      options: { readOnly: true },
    });
    expect(saved[0]).toMatchObject({
      userId: USER_A, weekStart: '2026-12-14', usageDate: '2026-12-20',
      title: 'Wochenreview 14.12.–20.12.2026', content: 'Starke Woche: 3 Einheiten.', inputTokens: 100,
    });
    expect(notify).toHaveBeenCalledWith(USER_A, `conversation-${USER_A}`);
  });

  it('writes the review in the style the user chose (P4e)', async () => {
    const { service, replies } = setup({ candidates: [candidate(USER_A, { persona: 'supportive' })] });
    await service.tick();
    expect(replies[0]).toMatchObject({ weeklyReview: true, persona: 'supportive' });
  });

  it('skips users without Grow Premium and never calls the model for them', async () => {
    const { service, replies, finished, notify } = setup({ candidates: [candidate(USER_A), candidate(USER_B)], premium: [USER_B] });
    expect(await service.tick()).toMatchObject({ created: 1, skipped: 1 });
    expect(finished).toEqual([{ userId: USER_A, status: 'skipped', code: 'NOT_PREMIUM' }]);
    expect(replies).toHaveLength(1);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('leaves users claimed by another instance alone', async () => {
    const { service, replies } = setup({ claimed: [USER_A] });
    expect(await service.tick()).toMatchObject({ created: 0, skipped: 0, failed: 0 });
    expect(replies).toHaveLength(0);
  });

  it('marks failures without retrying and without a push', async () => {
    const error = Object.assign(new Error('down'), { code: 'MENTOR_PROVIDER_UNAVAILABLE' });
    const { service, finished, notify, saved } = setup({ engine: async () => { throw error; } });
    expect(await service.tick()).toMatchObject({ created: 0, failed: 1 });
    expect(finished).toEqual([{ userId: USER_A, status: 'failed', code: 'MENTOR_PROVIDER_UNAVAILABLE' }]);
    expect(saved).toHaveLength(0);
    expect(notify).not.toHaveBeenCalled();
  });

  it('keeps the review when the push fails', async () => {
    const { service, notify } = setup();
    notify.mockRejectedValueOnce(new Error('expo down'));
    expect(await service.tick()).toMatchObject({ created: 1, failed: 0 });
  });

  it('uses memories only when the user allows them', async () => {
    const withMemory = setup();
    await withMemory.service.tick();
    expect(withMemory.memoryService.forPrompt).toHaveBeenCalledWith(USER_A);

    const withoutMemory = setup({ candidates: [candidate(USER_A, { memory_enabled: false })] });
    await withoutMemory.service.tick();
    expect(withoutMemory.memoryService.forPrompt).not.toHaveBeenCalled();
  });

  it('does not run two ticks at the same time', async () => {
    let release: () => void = () => undefined;
    const blocked = new Promise<void>((resolve) => { release = resolve; });
    const { service, replies } = setup({
      engine: async (input) => {
        replies.push(input);
        await blocked;
        return { content: 'ok', promptVersion: 'v', provider: 'p', model: 'm', inputTokens: 1, outputTokens: 1, truncated: false, crisisSignal: false };
      },
    });
    const first = service.tick();
    await vi.waitFor(() => expect(replies).toHaveLength(1));
    expect(await service.tick()).toEqual({ due: false, created: 0, skipped: 0, failed: 0 });
    release();
    expect((await first).created).toBe(1);
  });

  it('formats the title across months and years', () => {
    expect(weeklyReviewTitle({ year: 2026, month: 12, day: 28 }, { year: 2027, month: 1, day: 3 }))
      .toBe('Wochenreview 28.12.–03.01.2027');
  });

  it('adds the weekly review instructions to the system prompt', () => {
    const prompt = buildMentorSystemPrompt({ now: SUNDAY_EVENING, weeklyReview: true, actionsAvailable: true });
    expect(prompt).toContain('Weekly review:');
    expect(prompt).toContain('Do not propose changes');
    expect(buildMentorSystemPrompt({ now: SUNDAY_EVENING })).not.toContain('Weekly review:');
  });

  it('sends one push per device with the conversation and removes dead tokens', async () => {
    const send = vi.fn(async () => ({ sent: 1, failed: 0, invalidTokens: ['dead'] }));
    const repository = {
      getUserTokens: vi.fn(async () => [{ user_id: USER_A, token: 'live' }, { user_id: USER_A, token: 'dead' }, { user_id: USER_A, token: 'live' }]),
      deleteTokens: vi.fn(async () => undefined),
    };
    await createMentorWeeklyReviewNotifier({ repository, client: { send } })(USER_A, 'conversation-1');
    const messages = (send.mock.calls[0] as unknown as [Array<Record<string, unknown>>])[0];
    expect(messages.map((message) => message.to)).toEqual(['live', 'dead']);
    expect(messages[0]).toMatchObject({
      title: 'Dein Wochenreview ist da',
      data: { type: 'mentor_weekly_review', conversation_id: 'conversation-1' },
    });
    expect(repository.deleteTokens).toHaveBeenCalledWith(['dead']);
  });
});

describe('read-only mentor tool sessions', () => {
  const read: MentorActionDefinition = {
    type: 'habit.list', kind: 'read', description: 'read', inputSchema: z.object({}).strict(), jsonSchema: {},
    summarize: () => 'lesen', execute: async () => ({ data: { ok: true } }),
  };
  const write: MentorActionDefinition = {
    type: 'habit.create', kind: 'write', description: 'write', inputSchema: z.object({}).strict(), jsonSchema: {},
    summarize: () => 'anlegen', execute: async () => ({}),
  };

  it('offers and runs only read tools', async () => {
    const service = createMentorActionService({
      repository: {} as MentorActionRepository,
      registry: createMentorActionRegistry([read, write]),
    });
    const session = service.createToolSession(USER_A, {}, { readOnly: true });
    expect(session.tools.map((tool) => tool.name)).toEqual(['habit__list']);
    expect(await session.onToolCall({ name: 'habit__create', input: {} })).toMatchObject({ isError: true });
    expect(session.proposals).toEqual([]);
    expect((await session.onToolCall({ name: 'habit__list', input: {} })).isError).toBeFalsy();

    const normal = service.createToolSession(USER_A);
    expect(normal.tools.map((tool) => tool.name)).toEqual(['habit__list', 'habit__create']);
  });
});
