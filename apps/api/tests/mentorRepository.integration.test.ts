import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { createMentorRepository, type MentorRepository } from '../src/modules/mentor/mentorRepository.js';
import {
  createMentorMemoryRepository,
  type MentorMemoryRepository,
} from '../src/modules/mentor/memory/mentorMemoryRepository.js';
import {
  createMentorActionRepository,
  type MentorActionRepository,
} from '../src/modules/mentor/actions/mentorActionRepository.js';
import { createMentorWeeklyReviewRepository } from '../src/modules/mentor/weeklyReview/mentorWeeklyReviewRepository.js';
import { createMentorAdminRepository } from '../src/modules/mentor/admin/mentorAdminRepository.js';

const expectedDatabaseName = 'grow_api_integration_test';
const expectedPort = '55432';
const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';

const dropMentorObjects = `
  drop table if exists public.mentor_weekly_reviews cascade;
  drop table if exists public.mentor_actions cascade;
  drop table if exists public.mentor_memories cascade;
  drop table if exists public.mentor_messages, public.mentor_conversations,
    public.mentor_usage_daily, public.mentor_settings cascade;
  drop function if exists public.touch_mentor_conversation();
  drop function if exists public.set_mentor_updated_at();
`;

function guardedUrl(): string {
  const value = process.env.TEST_DATABASE_URL;
  if (!value || process.env.ALLOW_INTEGRATION_DB_RESET !== 'true') {
    throw new Error('Guarded local integration database configuration is required.');
  }
  const url = new URL(value);
  const database = decodeURIComponent(url.pathname.slice(1));
  if (url.hostname !== '127.0.0.1' || url.port !== expectedPort || database !== expectedDatabaseName) {
    throw new Error('Mentor integration tests only allow the guarded local test database.');
  }
  if (process.env.DATABASE_URL && process.env.DATABASE_URL === value) {
    throw new Error('TEST_DATABASE_URL must not equal DATABASE_URL.');
  }
  return value;
}

const assistant = {
  content: 'Antwort',
  promptVersion: 'mentor-test',
  provider: 'mock',
  model: 'mock-model',
  inputTokens: 10,
  outputTokens: 20,
};

describe('mentor repository PostgreSQL integration', () => {
  let pool: Pool;
  let repository: MentorRepository;
  let memories: MentorMemoryRepository;
  let actions: MentorActionRepository;

  beforeAll(async () => {
    pool = new Pool({ connectionString: guardedUrl(), max: 12 });
    await pool.query(`
      ${dropMentorObjects}
      drop table if exists auth.users cascade;
      create schema if not exists auth;
      do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
      do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
      do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
      create table auth.users (id uuid primary key);
    `);
    await pool.query(await readFile(
      new URL('../../../supabase/migrations/20270120120000_mentor_foundation.sql', import.meta.url),
      'utf8',
    ));
    await pool.query(await readFile(
      new URL('../../../supabase/migrations/20270120130000_mentor_memories.sql', import.meta.url),
      'utf8',
    ));
    await pool.query(await readFile(
      new URL('../../../supabase/migrations/20270120140000_mentor_actions.sql', import.meta.url),
      'utf8',
    ));
    await pool.query(await readFile(
      new URL('../../../supabase/migrations/20270120150000_mentor_weekly_review.sql', import.meta.url),
      'utf8',
    ));
    await pool.query(await readFile(
      new URL('../../../supabase/migrations/20270120160000_mentor_message_feedback.sql', import.meta.url),
      'utf8',
    ));
    await pool.query(await readFile(
      new URL('../../../supabase/migrations/20270120170000_mentor_persona.sql', import.meta.url),
      'utf8',
    ));
    repository = createMentorRepository(() => pool);
    memories = createMentorMemoryRepository(() => pool);
    actions = createMentorActionRepository(() => pool);
  });

  beforeEach(async () => {
    await pool.query(`truncate public.mentor_weekly_reviews, public.mentor_actions, public.mentor_memories, public.mentor_messages, public.mentor_conversations,
      public.mentor_usage_daily, public.mentor_settings, auth.users cascade`);
    await pool.query('insert into auth.users (id) values ($1), ($2)', [userA, userB]);
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await pool.query(`${dropMentorObjects} drop table if exists auth.users cascade;`);
    } finally {
      await pool.end();
    }
  });

  it('stores the mentor persona with balanced as default (P4e)', async () => {
    expect((await repository.grantConsent(userA, 'v1')).persona).toBe('balanced');
    expect((await repository.updateSettings(userA, { persona: 'direct' })).persona).toBe('direct');
    expect((await repository.updateSettings(userA, { memory_enabled: false })).persona).toBe('direct');
    expect((await repository.updateSettings(userB, { persona: 'supportive' })).persona).toBe('supportive');
    await expect(pool.query(
      `update public.mentor_settings set persona = 'rude' where user_id = $1`,
      [userA],
    )).rejects.toThrow(/mentor_settings_persona_check/);
  });

  it('grants and withdraws consent idempotently', async () => {
    expect(await repository.getSettings(userA)).toBeNull();
    expect(await repository.withdrawConsent(userA)).toBeNull();
    expect((await repository.grantConsent(userA, 'v1')).consent_version).toBe('v1');
    expect((await repository.grantConsent(userA, 'v1')).consent_version).toBe('v1');
    const withdrawn = await repository.withdrawConsent(userA);
    expect(withdrawn).toMatchObject({ consent_version: null, consented_at: null, memory_enabled: true });
  });

  it('reserves daily quota atomically under concurrency', async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, () => repository.consumeDailyQuota(userA, '2026-11-27', 3)),
    );
    expect(results.filter((value) => value !== null).sort()).toEqual([1, 2, 3]);
    expect(await repository.getDailyUsage(userA, '2026-11-27')).toBe(3);
    expect(await repository.getDailyUsage(userA, '2026-11-28')).toBe(0);
    expect(await repository.getDailyUsage(userB, '2026-11-27')).toBe(0);

    await repository.refundDailyQuota(userA, '2026-11-27');
    expect(await repository.getDailyUsage(userA, '2026-11-27')).toBe(2);
    expect(await repository.consumeDailyQuota(userA, '2026-11-27', 3)).toBe(3);
  });

  it('saves an exchange in order, creates the conversation and tracks tokens', async () => {
    await repository.consumeDailyQuota(userA, '2026-11-27', 30);
    const saved = await repository.saveExchange({
      userId: userA,
      conversationId: null,
      newConversationTitle: 'Training',
      userContent: 'Frage',
      userCreatedAt: new Date(),
      assistant,
      usageDate: '2026-11-27',
    });
    expect(saved?.conversation.title).toBe('Training');
    expect(saved?.conversation.last_message_at).not.toBeNull();

    const conversationId = saved!.conversation.id;
    await repository.consumeDailyQuota(userA, '2026-11-27', 30);
    await repository.saveExchange({
      userId: userA,
      conversationId,
      newConversationTitle: 'ignored',
      userContent: 'Folgefrage',
      userCreatedAt: new Date(),
      assistant: { ...assistant, content: 'Zweite Antwort' },
      usageDate: '2026-11-27',
    });

    const recent = await repository.recentMessages(userA, conversationId, 10);
    expect(recent.map((m) => [m.role, m.content])).toEqual([
      ['user', 'Frage'],
      ['assistant', 'Antwort'],
      ['user', 'Folgefrage'],
      ['assistant', 'Zweite Antwort'],
    ]);
    expect((await repository.recentMessages(userA, conversationId, 2)).map((m) => m.content))
      .toEqual(['Folgefrage', 'Zweite Antwort']);

    const usage = await pool.query('select message_count, input_tokens, output_tokens from public.mentor_usage_daily');
    expect(usage.rows[0]).toEqual({ message_count: 2, input_tokens: '20', output_tokens: '40' });

    const stored = await pool.query(
      `select prompt_version, provider, model from public.mentor_messages where role = 'assistant' limit 1`,
    );
    expect(stored.rows[0]).toEqual({ prompt_version: 'mentor-test', provider: 'mock', model: 'mock-model' });
  });

  it('paginates messages with a cursor and rejects foreign cursors', async () => {
    // Fixed, clearly increasing times: the assistant row uses the database clock, and two
    // exchanges inside the same millisecond would otherwise interleave (never happens in the app).
    const base = Date.now() + 60_000;
    const first = await repository.saveExchange({
      userId: userA, conversationId: null, newConversationTitle: 'A', userContent: 'q1',
      userCreatedAt: new Date(base), assistant: { ...assistant, content: 'a1' }, usageDate: '2026-11-27',
    });
    const conversationId = first!.conversation.id;
    await repository.saveExchange({
      userId: userA, conversationId, newConversationTitle: 'A', userContent: 'q2',
      userCreatedAt: new Date(base + 1_000), assistant: { ...assistant, content: 'a2' }, usageDate: '2026-11-27',
    });

    const newest = await repository.listMessages(userA, conversationId, 2);
    expect(newest!.map((m) => m.content)).toEqual(['a2', 'q2']);
    const older = await repository.listMessages(userA, conversationId, 10, newest![1].id);
    expect(older!.map((m) => m.content)).toEqual(['a1', 'q1']);

    const other = await repository.saveExchange({
      userId: userB, conversationId: null, newConversationTitle: 'B', userContent: 'b',
      userCreatedAt: new Date(), assistant, usageDate: '2026-11-27',
    });
    expect(await repository.listMessages(userA, conversationId, 10, other!.userMessage.id)).toBeNull();
  });

  it('replaces only the derived title and only for the owner (P4b)', async () => {
    const saved = await repository.saveExchange({
      userId: userA, conversationId: null, newConversationTitle: 'Erste Zeile', userContent: 'Erste Zeile',
      userCreatedAt: new Date(), assistant, usageDate: '2026-11-27',
    });
    const conversationId = saved!.conversation.id;

    expect(await repository.replaceDerivedTitle(userB, conversationId, 'Erste Zeile', 'Hijack')).toBe(false);
    expect(await repository.replaceDerivedTitle(userA, conversationId, 'Erste Zeile', 'KI-Titel')).toBe(true);
    expect((await repository.findConversation(userA, conversationId))?.title).toBe('KI-Titel');

    await repository.renameConversation(userA, conversationId, 'Eigener Titel');
    expect(await repository.replaceDerivedTitle(userA, conversationId, 'KI-Titel', 'Später')).toBe(false);
    expect((await repository.findConversation(userA, conversationId))?.title).toBe('Eigener Titel');
  });

  it('stores reply feedback only on own assistant messages and enforces the rules (P4c)', async () => {
    const saved = await repository.saveExchange({
      userId: userA, conversationId: null, newConversationTitle: 'F', userContent: 'Frage',
      userCreatedAt: new Date(), assistant, usageDate: '2026-11-27',
    });
    const replyId = saved!.assistantMessage.id;
    expect(saved!.assistantMessage.feedback_rating).toBeNull();

    expect(await repository.setMessageFeedback(userB, replyId, 1, null)).toBeNull();
    expect(await repository.setMessageFeedback(userA, saved!.userMessage.id, 1, null)).toBeNull();

    const down = await repository.setMessageFeedback(userA, replyId, -1, 'wrong');
    expect(down).toMatchObject({ feedback_rating: -1, feedback_reason: 'wrong' });
    const up = await repository.setMessageFeedback(userA, replyId, 1, 'wrong');
    expect(up).toMatchObject({ feedback_rating: 1, feedback_reason: null });
    const at = await pool.query('select feedback_at from public.mentor_messages where id = $1', [replyId]);
    expect(at.rows[0].feedback_at).not.toBeNull();

    const cleared = await repository.setMessageFeedback(userA, replyId, null, null);
    expect(cleared).toMatchObject({ feedback_rating: null, feedback_reason: null });
    const clearedAt = await pool.query('select feedback_at from public.mentor_messages where id = $1', [replyId]);
    expect(clearedAt.rows[0].feedback_at).toBeNull();

    await expect(pool.query(
      `update public.mentor_messages set feedback_rating = -1, feedback_reason = 'free text' where id = $1`,
      [replyId],
    )).rejects.toThrow(/mentor_messages_feedback_reason_check/);
    await expect(pool.query(
      'update public.mentor_messages set feedback_rating = 1 where id = $1',
      [saved!.userMessage.id],
    )).rejects.toThrow(/mentor_messages_feedback_rating_check/);
  });

  it('aggregates admin overview numbers without content (P4d)', async () => {
    const admin = createMentorAdminRepository(() => pool);
    await repository.grantConsent(userA, 'v1');
    await repository.grantConsent(userB, 'v1');
    await repository.updateSettings(userB, { weekly_review_enabled: false });
    const saved = await repository.saveExchange({
      userId: userA, conversationId: null, newConversationTitle: 'Geheim', userContent: 'geheim',
      userCreatedAt: new Date(), assistant, usageDate: '2026-12-20',
    });
    await repository.consumeDailyQuota(userA, '2026-12-20', 10);
    await repository.consumeDailyQuota(userA, '2026-12-20', 10);
    await repository.consumeDailyQuota(userB, '2026-12-21', 10);
    await repository.consumeDailyQuota(userB, '2026-11-01', 10);
    await repository.addTokenUsage(userA, '2026-12-20', 120, 30);
    await repository.setMessageFeedback(userA, saved!.assistantMessage.id, -1, 'tone');
    await memories.applyOperations(userA, [{ type: 'add', category: 'goals', content: 'Mag Laufen' }], null);
    await pool.query(
      `insert into public.mentor_actions (user_id, type, payload, summary, status)
       values ($1, 'todos.create', '{}', 'x', 'executed'), ($1, 'todos.create', '{}', 'y', 'rejected')`,
      [userA],
    );
    await pool.query(
      `insert into public.mentor_weekly_reviews (user_id, week_start, status) values ($1, '2026-12-15', 'done')`,
      [userA],
    );

    const rows = await admin.overview({
      fromDate: '2026-12-15', toDate: '2026-12-21', since: new Date(Date.now() - 7 * 24 * 3600 * 1000),
    });
    expect(rows.consentedUsers).toBe(2);
    expect(rows.weeklyReviewEnabledUsers).toBe(1);
    expect(rows.activeUsers).toBe(2);
    expect(rows.activeMemories).toBe(1);
    expect(rows.days.map((day) => [day.date, day.messages, day.activeUsers])).toEqual([
      ['2026-12-20', 2, 1],
      ['2026-12-21', 1, 1],
    ]);
    expect(rows.days[0]).toMatchObject({ inputTokens: 120, outputTokens: 30 });
    expect(rows.feedback).toEqual([{ rating: -1, reason: 'tone', count: 1 }]);
    expect(rows.actions.sort((a, b) => a.status.localeCompare(b.status))).toEqual([
      { type: 'todos.create', status: 'executed', count: 1 },
      { type: 'todos.create', status: 'rejected', count: 1 },
    ]);
    expect(rows.weeklyReviews).toEqual([{ status: 'done', count: 1 }]);
    expect(JSON.stringify(rows)).not.toMatch(/geheim|Geheim|Laufen/);
  });

  it('never touches another user conversation', async () => {
    const saved = await repository.saveExchange({
      userId: userA, conversationId: null, newConversationTitle: 'Privat', userContent: 'geheim',
      userCreatedAt: new Date(), assistant, usageDate: '2026-11-27',
    });
    const conversationId = saved!.conversation.id;

    expect(await repository.findConversation(userB, conversationId)).toBeNull();
    expect(await repository.listMessages(userB, conversationId, 10)).toEqual([]);
    expect(await repository.recentMessages(userB, conversationId, 10)).toEqual([]);
    expect(await repository.renameConversation(userB, conversationId, 'Hijack')).toBeNull();
    expect(await repository.deleteConversation(userB, conversationId)).toBe(false);
    expect(await repository.saveExchange({
      userId: userB, conversationId, newConversationTitle: 'x', userContent: 'x',
      userCreatedAt: new Date(), assistant, usageDate: '2026-11-27',
    })).toBeNull();
    expect(await repository.listConversations(userB, 10, 0)).toEqual([]);

    expect((await repository.findConversation(userA, conversationId))?.title).toBe('Privat');
    expect(await repository.recentMessages(userA, conversationId, 10)).toHaveLength(2);
  });

  it('orders conversations by latest activity and deletes with messages', async () => {
    const older = await repository.saveExchange({
      userId: userA, conversationId: null, newConversationTitle: 'Alt', userContent: '1',
      userCreatedAt: new Date('2026-11-01T10:00:00Z'), assistant, usageDate: '2026-11-01',
    });
    const newer = await repository.saveExchange({
      userId: userA, conversationId: null, newConversationTitle: 'Neu', userContent: '2',
      userCreatedAt: new Date('2026-11-02T10:00:00Z'), assistant, usageDate: '2026-11-02',
    });
    await repository.saveExchange({
      userId: userA, conversationId: older!.conversation.id, newConversationTitle: 'x', userContent: '3',
      userCreatedAt: new Date(Date.now() + 60_000), assistant, usageDate: '2026-11-27',
    });

    expect((await repository.listConversations(userA, 10, 0)).map((c) => c.title)).toEqual(['Alt', 'Neu']);
    expect((await repository.listConversations(userA, 1, 1)).map((c) => c.title)).toEqual(['Neu']);

    expect(await repository.deleteConversation(userA, newer!.conversation.id)).toBe(true);
    const remaining = await pool.query('select count(*)::int as count from public.mentor_messages');
    expect(remaining.rows[0].count).toBe(4);
  });

  it('stores memories per user, ignores foreign ids and keeps resolved facts', async () => {
    await memories.applyOperations(userA, [
      { type: 'add', category: 'health', content: 'Linkes Knie verletzt' },
      { type: 'add', category: 'goals', content: '10 km laufen' },
    ], null);
    await memories.applyOperations(userB, [{ type: 'add', category: 'other', content: 'B-Fakt' }], null);
    const listA = await memories.list(userA, 10);
    expect(listA.map((m) => m.content).sort()).toEqual(['10 km laufen', 'Linkes Knie verletzt']);
    const knee = listA.find((m) => m.content.includes('Knie'))!;
    const factOfB = (await memories.list(userB, 10))[0];

    await memories.applyOperations(userA, [
      { type: 'resolve', id: knee.id },
      { type: 'update', id: factOfB.id, content: 'hijack' },
      { type: 'resolve', id: factOfB.id },
    ], null);
    expect((await memories.list(userB, 10))[0]).toMatchObject({ content: 'B-Fakt', status: 'active' });
    expect((await memories.list(userA, 10)).find((m) => m.id === knee.id)?.status).toBe('resolved');
    expect(await memories.countActive(userA)).toBe(1);

    expect(await memories.update(userB, knee.id, { content: 'x' })).toBeNull();
    expect(await memories.delete(userB, knee.id)).toBe(false);
    expect((await memories.update(userA, knee.id, { content: 'Knie wieder fit' }))?.content).toBe('Knie wieder fit');
    expect(await memories.deleteAll(userA)).toBe(2);
    expect(await memories.list(userB, 10)).toHaveLength(1);
  });

  it('enforces memory constraints, denies client roles and cascades', async () => {
    await expect(memories.applyOperations(userA, [{ type: 'add', category: 'nope' as never, content: 'x' }], null))
      .rejects.toMatchObject({ code: '23514' });
    await expect(memories.applyOperations(userA, [{ type: 'add', category: 'other', content: 'x'.repeat(301) }], null))
      .rejects.toMatchObject({ code: '23514' });
    expect(await memories.list(userA, 10)).toEqual([]);

    const saved = await repository.saveExchange({
      userId: userA, conversationId: null, newConversationTitle: 'T', userContent: 'Knie verletzt',
      userCreatedAt: new Date(), assistant, usageDate: '2026-11-27',
    });
    await memories.applyOperations(userA, [{ type: 'add', category: 'health', content: 'Knie verletzt' }], saved!.userMessage.id);

    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query('set local role authenticated');
      await expect(client.query('select * from public.mentor_memories')).rejects.toMatchObject({ code: '42501' });
    } finally {
      await client.query('rollback');
      client.release();
    }

    await repository.deleteConversation(userA, saved!.conversation.id);
    const kept = await pool.query('select source_message_id from public.mentor_memories');
    expect(kept.rows).toEqual([{ source_message_id: null }]);

    await pool.query('delete from auth.users where id = $1', [userA]);
    expect((await pool.query('select 1 from public.mentor_memories')).rowCount).toBe(0);
  });

  it('upserts memory setting and adds token usage', async () => {
    expect((await repository.updateSettings(userA, { memory_enabled: false })).memory_enabled).toBe(false);
    expect(await repository.updateSettings(userA, { journal_access_enabled: true })).toMatchObject({
      memory_enabled: false, journal_access_enabled: true, notes_access_enabled: false,
    });
    expect((await repository.updateSettings(userB, { notes_access_enabled: true }))).toMatchObject({
      memory_enabled: true, journal_access_enabled: false, notes_access_enabled: true,
    });
    expect((await repository.getSettings(userA))?.consent_version).toBeNull();
    await repository.addTokenUsage(userA, '2026-11-27', 100, 10);
    await repository.addTokenUsage(userA, '2026-11-27', 50, 5);
    const usage = await pool.query('select message_count, input_tokens, output_tokens from public.mentor_usage_daily');
    expect(usage.rows[0]).toEqual({ message_count: 0, input_tokens: '150', output_tokens: '15' });
  });

  async function proposeOne(userId: string, title = 'Lesen') {
    const saved = await repository.saveExchange({
      userId, conversationId: null, newConversationTitle: 'T', userContent: 'Leg an',
      userCreatedAt: new Date(), assistant, usageDate: '2026-11-27',
      proposedActions: [{ type: 'habit.create', payload: { name: title }, summary: `Gewohnheit „${title}“ anlegen` }],
    });
    return saved!;
  }

  it('stores proposals with the assistant message in the same transaction', async () => {
    const saved = await proposeOne(userA);
    expect(saved.actions).toHaveLength(1);
    expect(saved.actions[0]).toMatchObject({
      type: 'habit.create', payload: { name: 'Lesen' }, status: 'proposed', message_id: saved.assistantMessage.id,
    });
    expect(await actions.listForMessages(userA, [saved.assistantMessage.id])).toHaveLength(1);
    expect(await actions.listForMessages(userB, [saved.assistantMessage.id])).toEqual([]);
  });

  it('claims an action exactly once under concurrent confirms', async () => {
    const actionId = (await proposeOne(userA)).actions[0].id;
    const claims = await Promise.all(Array.from({ length: 8 }, () => actions.claim(userA, actionId, 60_000)));
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(await actions.claim(userB, actionId, 60_000)).toBeNull();

    const done = await actions.finish(userA, actionId, { status: 'executed', resultRef: { habit_id: 'h1' } });
    expect(done).toMatchObject({ status: 'executed', result_ref: { habit_id: 'h1' } });
    expect(await actions.finish(userA, actionId, { status: 'failed', errorCode: 'X' })).toBeNull();
    expect(await actions.decide(userA, actionId, 'rejected')).toBeNull();
  });

  it('respects ownership, expiry and decisions', async () => {
    const actionId = (await proposeOne(userA)).actions[0].id;
    expect(await actions.find(userB, actionId)).toBeNull();
    expect(await actions.decide(userB, actionId, 'rejected')).toBeNull();

    await pool.query(`update public.mentor_actions set created_at = now() - interval '8 days' where id = $1`, [actionId]);
    expect(await actions.claim(userA, actionId, 7 * 24 * 60 * 60 * 1000)).toBeNull();
    expect((await actions.decide(userA, actionId, 'expired'))?.status).toBe('expired');
    expect(await actions.claim(userA, actionId, Number.MAX_SAFE_INTEGER)).toBeNull();
  });

  it('enforces action constraints, denies client roles and cascades', async () => {
    const saved = await proposeOne(userA);
    const bad = (type: string, payload: unknown, summary: string) => pool.query(
      `insert into public.mentor_actions (user_id, type, payload, summary) values ($1, $2, $3, $4)`,
      [userA, type, payload, summary],
    );
    await expect(bad('Habit Create', { a: 1 }, 'x')).rejects.toMatchObject({ code: '23514' });
    await expect(bad('habit.create', JSON.stringify([1, 2]), 'x')).rejects.toMatchObject({ code: '23514' });
    await expect(bad('habit.create', { a: 1 }, ' ')).rejects.toMatchObject({ code: '23514' });
    await expect(pool.query(`update public.mentor_actions set status = 'done'`)).rejects.toMatchObject({ code: '23514' });

    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query('set local role authenticated');
      await expect(client.query('select * from public.mentor_actions')).rejects.toMatchObject({ code: '42501' });
    } finally {
      await client.query('rollback');
      client.release();
    }

    await repository.deleteConversation(userA, saved.conversation.id);
    expect((await pool.query('select conversation_id, message_id from public.mentor_actions')).rows)
      .toEqual([{ conversation_id: null, message_id: null }]);
    await pool.query('delete from auth.users where id = $1', [userA]);
    expect((await pool.query('select 1 from public.mentor_actions')).rowCount).toBe(0);
  });

  describe('weekly review (P3)', () => {
    const weekStart = '2026-12-14';
    const activeSince = new Date('2026-11-22T00:00:00Z');

    async function activeUser(userId: string) {
      await repository.grantConsent(userId, 'v1');
      await pool.query(`insert into public.mentor_conversations (id, user_id, title)
        values (gen_random_uuid(), $1, 'Chat')`, [userId]);
      await pool.query(`insert into public.mentor_messages (conversation_id, user_id, role, content, created_at)
        select id, user_id, 'user', 'Hallo', '2026-12-10T10:00:00Z' from public.mentor_conversations where user_id = $1`, [userId]);
    }

    it('lists only consented, active users with the review switched on', async () => {
      const weekly = createMentorWeeklyReviewRepository(() => pool);
      await activeUser(userA);
      await activeUser(userB);
      await repository.updateSettings(userB, { weekly_review_enabled: false });
      expect(await weekly.listCandidates({ weekStart, activeSince, consentVersion: 'v1', limit: 10 }))
        .toEqual([{ user_id: userA, memory_enabled: true, journal_access_enabled: false, notes_access_enabled: false, persona: 'balanced' }]);
      expect(await weekly.listCandidates({ weekStart, activeSince: new Date('2026-12-11T00:00:00Z'), consentVersion: 'v1', limit: 10 }))
        .toEqual([]);
      await repository.withdrawConsent(userA);
      expect(await weekly.listCandidates({ weekStart, activeSince, consentVersion: 'v1', limit: 10 })).toEqual([]);
    });

    it('claims once per user and week, also under concurrency', async () => {
      const weekly = createMentorWeeklyReviewRepository(() => pool);
      await activeUser(userA);
      const claims = await Promise.all(Array.from({ length: 6 }, () => weekly.claim(userA, weekStart)));
      expect(claims.filter(Boolean)).toHaveLength(1);
      expect(await weekly.listCandidates({ weekStart, activeSince, consentVersion: 'v1', limit: 10 })).toEqual([]);
      expect(await weekly.claim(userA, '2026-12-21')).toBe(true);

      await weekly.finish(userA, weekStart, 'skipped', 'NOT_PREMIUM');
      const row = await pool.query('select status, error_code from public.mentor_weekly_reviews where user_id = $1 and week_start = $2', [userA, weekStart]);
      expect(row.rows[0]).toEqual({ status: 'skipped', error_code: 'NOT_PREMIUM' });
    });

    it('stores the review as a new chat with tokens but without using the daily quota', async () => {
      const weekly = createMentorWeeklyReviewRepository(() => pool);
      await activeUser(userA);
      await repository.consumeDailyQuota(userA, '2026-12-20', 20);
      await weekly.claim(userA, weekStart);
      const conversationId = await weekly.save({
        userId: userA, weekStart, usageDate: '2026-12-20', title: 'Wochenreview 14.12.–20.12.2026',
        content: 'Starke Woche!', promptVersion: 'mentor-test', provider: 'mock', model: 'mock-model',
        inputTokens: 100, outputTokens: 50,
      });
      const conversation = await repository.findConversation(userA, conversationId);
      expect(conversation).toMatchObject({ title: 'Wochenreview 14.12.–20.12.2026' });
      expect(conversation?.last_message_at).not.toBeNull();
      expect((await repository.listMessages(userA, conversationId, 10))?.map((message) => message.role)).toEqual(['assistant']);
      expect(await repository.findConversation(userB, conversationId)).toBeNull();
      const usage = await pool.query('select message_count, input_tokens, output_tokens from public.mentor_usage_daily where user_id = $1', [userA]);
      expect(usage.rows[0]).toEqual({ message_count: 1, input_tokens: '100', output_tokens: '50' });
      const review = await pool.query('select status, conversation_id from public.mentor_weekly_reviews where user_id = $1', [userA]);
      expect(review.rows[0]).toEqual({ status: 'done', conversation_id: conversationId });

      // Deleting the chat keeps the week marked as done.
      await repository.deleteConversation(userA, conversationId);
      expect((await pool.query('select status, conversation_id from public.mentor_weekly_reviews')).rows[0])
        .toEqual({ status: 'done', conversation_id: null });
    });

    it('denies client roles and cascades with the user', async () => {
      await activeUser(userA);
      await createMentorWeeklyReviewRepository(() => pool).claim(userA, weekStart);
      for (const role of ['anon', 'authenticated']) {
        const privileges = await pool.query(
          `select has_table_privilege($1, 'public.mentor_weekly_reviews', 'select') as can_select`,
          [role],
        );
        expect(privileges.rows[0].can_select).toBe(false);
      }
      await pool.query('delete from auth.users where id = $1', [userA]);
      expect((await pool.query('select 1 from public.mentor_weekly_reviews')).rowCount).toBe(0);
    });
  });
});

