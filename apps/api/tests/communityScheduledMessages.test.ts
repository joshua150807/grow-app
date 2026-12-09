import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { ScheduledMessageRepository, ScheduledMessageRow } from '../src/modules/community/scheduledMessageRepository.js';
import {
  SCHEDULED_MESSAGE_MAX_ATTEMPTS,
  SCHEDULED_MESSAGE_MAX_PENDING,
  createScheduledMessageDispatcher,
  createScheduledMessageService,
} from '../src/modules/community/scheduledMessageService.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const conversationId = '33333333-3333-4333-8333-333333333333';
const otherConversationId = '66666666-6666-4666-8666-666666666666';
const scheduledId = '44444444-4444-4444-8444-444444444444';
const messageId = '55555555-5555-4555-8555-555555555555';
const verify: AuthTokenVerifier = async (token) => token === 'me' ? me : null;
const headers = { authorization: 'Bearer me' };
const NOW = Date.parse('2026-12-07T10:00:00.000Z');

function row(overrides: Partial<ScheduledMessageRow> = {}): ScheduledMessageRow {
  return {
    id: scheduledId,
    conversation_id: conversationId,
    sender_id: me.id,
    client_message_id: 'client-0001',
    body: 'Hallo später',
    send_at: '2026-12-07T12:00:00.000Z',
    status: 'pending',
    attempts: 0,
    created_at: '2026-12-07T10:00:00.000Z',
    ...overrides,
  };
}

function repository(overrides: Partial<ScheduledMessageRepository> = {}): ScheduledMessageRepository {
  return {
    create: vi.fn(async () => row()),
    listPending: vi.fn(async () => [row()]),
    countPending: vi.fn(async () => 0),
    cancel: vi.fn(async () => true),
    claimDue: vi.fn(async () => []),
    markSent: vi.fn(async () => undefined),
    markFailed: vi.fn(async () => undefined),
    ...overrides,
  };
}

function app(repo: ScheduledMessageRepository, member = true) {
  return buildApp({
    authTokenVerifier: verify,
    communityEnabled: true,
    rateLimit: { disabled: true },
    scheduledMessageService: createScheduledMessageService(repo, { isActiveMember: async () => member }, () => NOW),
  });
}

const payload = { client_message_id: 'client-0001', body: '  Hallo später  ', send_at: '2026-12-07T12:00:00.000Z' };

describe('scheduled community messages', () => {
  it('requires auth and the community flag', async () => {
    const server = app(repository());
    const anonymous = await server.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/scheduled-messages` });
    expect(anonymous.statusCode).toBe(401);
    await server.close();

    const disabled = buildApp({ authTokenVerifier: verify, communityEnabled: false, rateLimit: { disabled: true } });
    const off = await disabled.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/scheduled-messages`, headers });
    expect(off.statusCode).toBe(404);
    await disabled.close();
  });

  it('creates a scheduled message with a trimmed body for a member', async () => {
    const repo = repository();
    const server = app(repo);
    const response = await server.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/scheduled-messages`, headers, payload });
    expect(response.statusCode).toBe(201);
    expect(response.json().scheduled_message).toMatchObject({ id: scheduledId, status: 'pending', send_at: '2026-12-07T12:00:00.000Z' });
    expect(repo.create).toHaveBeenCalledWith(me.id, conversationId, {
      client_message_id: 'client-0001', body: 'Hallo später', send_at: '2026-12-07T12:00:00.000Z',
    });
    expect(response.json().scheduled_message).not.toHaveProperty('sender_id');
    await server.close();
  });

  it('rejects send times in the past, too soon or more than a year ahead', async () => {
    const repo = repository();
    const server = app(repo);
    for (const sendAt of ['2026-12-07T09:00:00.000Z', '2026-12-07T10:00:30.000Z', '2028-01-01T10:00:00.000Z', 'morgen']) {
      const response = await server.inject({
        method: 'POST', url: `/v1/conversations/${conversationId}/scheduled-messages`, headers, payload: { ...payload, send_at: sendAt },
      });
      expect(response.statusCode).toBe(400);
    }
    expect(repo.create).not.toHaveBeenCalled();
    await server.close();
  });

  it('hides conversations the caller is not a member of', async () => {
    const repo = repository();
    const server = app(repo, false);
    const create = await server.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/scheduled-messages`, headers, payload });
    expect(create.statusCode).toBe(404);
    const list = await server.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/scheduled-messages`, headers });
    expect(list.statusCode).toBe(404);
    expect(repo.create).not.toHaveBeenCalled();
    await server.close();
  });

  it('limits the number of pending scheduled messages', async () => {
    const repo = repository({ countPending: vi.fn(async () => SCHEDULED_MESSAGE_MAX_PENDING) });
    const server = app(repo);
    const response = await server.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/scheduled-messages`, headers, payload });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('SCHEDULED_MESSAGE_LIMIT');
    await server.close();
  });

  it('refuses a replayed client id that belongs to another conversation', async () => {
    const repo = repository({ create: vi.fn(async () => row({ conversation_id: otherConversationId })) });
    const server = app(repo);
    const response = await server.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/scheduled-messages`, headers, payload });
    expect(response.statusCode).toBe(409);
    await server.close();
  });

  it('lists and cancels only the caller\'s own messages', async () => {
    const repo = repository();
    const server = app(repo);
    const list = await server.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/scheduled-messages`, headers });
    expect(list.json().scheduled_messages).toHaveLength(1);
    expect(repo.listPending).toHaveBeenCalledWith(me.id, conversationId);

    const cancel = await server.inject({ method: 'DELETE', url: `/v1/conversations/${conversationId}/scheduled-messages/${scheduledId}`, headers });
    expect(cancel.statusCode).toBe(204);
    expect(repo.cancel).toHaveBeenCalledWith(me.id, conversationId, scheduledId);

    vi.mocked(repo.cancel).mockResolvedValueOnce(false);
    const missing = await server.inject({ method: 'DELETE', url: `/v1/conversations/${conversationId}/scheduled-messages/${scheduledId}`, headers });
    expect(missing.statusCode).toBe(404);
    await server.close();
  });
});

describe('scheduled message dispatcher', () => {
  it('sends due messages as their sender and pushes only new inserts', async () => {
    const repo = repository({ claimDue: vi.fn(async () => [row({ status: 'sending', attempts: 1 })]) });
    const sendMessage = vi.fn(async () => ({ message_id: messageId, inserted: true }));
    const notifyNewMessage = vi.fn();
    const dispatcher = createScheduledMessageDispatcher({ scheduled: repo, conversations: { sendMessage }, notifyNewMessage, now: () => NOW });
    expect(await dispatcher.tick()).toBe(1);
    expect(sendMessage).toHaveBeenCalledWith(me.id, conversationId, { client_message_id: 'client-0001', kind: 'text', body: 'Hallo später' });
    expect(repo.markSent).toHaveBeenCalledWith(scheduledId, messageId);
    expect(notifyNewMessage).toHaveBeenCalledWith(messageId);

    sendMessage.mockResolvedValueOnce({ message_id: messageId, inserted: false });
    notifyNewMessage.mockClear();
    await dispatcher.tick();
    expect(notifyNewMessage).not.toHaveBeenCalled();
  });

  it('fails permanently when the database refuses the send (e.g. blocked or left the group)', async () => {
    const repo = repository({ claimDue: vi.fn(async () => [row({ attempts: 1 })]) });
    const sendMessage = vi.fn(async () => { throw Object.assign(new Error('blocked'), { code: 'P0002' }); });
    const dispatcher = createScheduledMessageDispatcher({ scheduled: repo, conversations: { sendMessage }, now: () => NOW });
    await dispatcher.tick();
    expect(repo.markFailed).toHaveBeenCalledWith(scheduledId, 'NOT_FOUND', null);
    expect(repo.markSent).not.toHaveBeenCalled();
  });

  it('retries transient errors a limited number of times', async () => {
    const sendMessage = vi.fn(async () => { throw new Error('connection reset'); });
    const repo = repository({ claimDue: vi.fn(async () => [row({ attempts: 1 })]) });
    await createScheduledMessageDispatcher({ scheduled: repo, conversations: { sendMessage }, now: () => NOW }).tick();
    expect(repo.markFailed).toHaveBeenCalledWith(scheduledId, 'SEND_FAILED', new Date(NOW + 60_000));

    const lastTry = repository({ claimDue: vi.fn(async () => [row({ attempts: SCHEDULED_MESSAGE_MAX_ATTEMPTS })]) });
    await createScheduledMessageDispatcher({ scheduled: lastTry, conversations: { sendMessage }, now: () => NOW }).tick();
    expect(lastTry.markFailed).toHaveBeenCalledWith(scheduledId, 'SEND_FAILED', null);
  });

  it('claims with SKIP LOCKED so several instances never send the same row', async () => {
    const { createScheduledMessageRepository } = await import('../src/modules/community/scheduledMessageRepository.js');
    const query = vi.fn(async () => ({ rows: [], rowCount: 0 }));
    await createScheduledMessageRepository(() => ({ query }) as never).claimDue(10);
    const [[sql, params]] = query.mock.calls as unknown as Array<[string, unknown[]]>;
    expect(sql).toContain('for update skip locked');
    expect(sql).toContain("status = 'pending'");
    expect(params).toEqual([10]);
  });
});
