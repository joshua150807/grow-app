import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { PresenceRepository, ReadStateRow } from '../src/modules/community/presenceRepository.js';
import { createPresenceService, resolveLastReadByOthers } from '../src/modules/community/presenceService.js';
import type { ConversationService } from '../src/modules/community/conversationService.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const peer = '22222222-2222-4222-8222-222222222222';
const conversationId = '33333333-3333-4333-8333-333333333333';
const verify: AuthTokenVerifier = async (token) => token === 'me' ? me : null;
const headers = { authorization: 'Bearer me' };
const READ_AT = '2026-12-09T10:00:00.124Z';
const ACTIVE_AT = '2026-12-09T10:05:00.000Z';

function readState(overrides: Partial<ReadStateRow> = {}): ReadStateRow {
  return {
    type: 'direct',
    is_request: false,
    blocked: false,
    peer_id: peer,
    my_read_receipts: true,
    others_read_receipts: true,
    other_count: 1,
    last_read_by_others_at: READ_AT,
    ...overrides,
  };
}

function repository(overrides: Partial<PresenceRepository> = {}): PresenceRepository {
  return {
    touch: vi.fn(async () => undefined),
    getSettings: vi.fn(async () => ({ show_activity: true, read_receipts: true, message_permission: 'everyone' as const, allow_suggestions: true })),
    updateSettings: vi.fn(async (_userId, input) => ({ show_activity: true, read_receipts: true, message_permission: 'everyone' as const, allow_suggestions: true, ...input })),
    getReadState: vi.fn(async () => readState()),
    visibleActivity: vi.fn(async (_viewer: string, ids: string[]) => new Map(ids.map((id): [string, string] => [id, ACTIVE_AT]))),
    ...overrides,
  };
}

function app(repo: PresenceRepository, extra: Record<string, unknown> = {}) {
  return buildApp({
    authTokenVerifier: verify,
    communityEnabled: true,
    rateLimit: { disabled: true },
    presenceService: createPresenceService(repo),
    ...extra,
  });
}

describe('B1 read rules', () => {
  it('shows the read state of a direct chat only when both have read receipts on', () => {
    expect(resolveLastReadByOthers(readState())).toBe(READ_AT);
    expect(resolveLastReadByOthers(readState({ my_read_receipts: false }))).toBeNull();
    expect(resolveLastReadByOthers(readState({ others_read_receipts: false }))).toBeNull();
  });

  it('hides the read state for message requests, blocks and empty chats', () => {
    expect(resolveLastReadByOthers(readState({ is_request: true }))).toBeNull();
    expect(resolveLastReadByOthers(readState({ blocked: true }))).toBeNull();
    expect(resolveLastReadByOthers(readState({ other_count: 0 }))).toBeNull();
  });

  it('keeps group read states even when members switched read receipts off', () => {
    const group = readState({ type: 'group', peer_id: null, other_count: 4, my_read_receipts: false, others_read_receipts: false });
    expect(resolveLastReadByOthers(group)).toBe(READ_AT);
  });
});

describe('B1 presence routes', () => {
  it('requires auth and the community flag', async () => {
    const server = app(repository());
    expect((await server.inject({ method: 'POST', url: '/v1/community/presence' })).statusCode).toBe(401);
    await server.close();

    const disabled = buildApp({ authTokenVerifier: verify, communityEnabled: false, rateLimit: { disabled: true } });
    expect((await disabled.inject({ method: 'GET', url: '/v1/community/settings', headers })).statusCode).toBe(404);
    await disabled.close();
  });

  it('records a heartbeat for the signed-in user', async () => {
    const repo = repository();
    const server = app(repo);
    const response = await server.inject({ method: 'POST', url: '/v1/community/presence', headers });
    expect(response.statusCode).toBe(204);
    expect(repo.touch).toHaveBeenCalledWith(me.id);
    await server.close();
  });

  it('reads and updates the settings', async () => {
    const repo = repository();
    const server = app(repo);
    const read = await server.inject({ method: 'GET', url: '/v1/community/settings', headers });
    expect(read.json()).toEqual({ settings: { show_activity: true, read_receipts: true, message_permission: 'everyone', allow_suggestions: true } });

    const update = await server.inject({ method: 'PATCH', url: '/v1/community/settings', headers, payload: { read_receipts: false } });
    expect(update.statusCode).toBe(200);
    expect(update.json()).toEqual({ settings: { show_activity: true, read_receipts: false, message_permission: 'everyone', allow_suggestions: true } });
    expect(repo.updateSettings).toHaveBeenCalledWith(me.id, { read_receipts: false });

    const permission = await server.inject({ method: 'PATCH', url: '/v1/community/settings', headers, payload: { message_permission: 'following' } });
    expect(permission.json().settings.message_permission).toBe('following');
    await server.close();
  });

  it('rejects empty, unknown or wrongly typed settings', async () => {
    const repo = repository();
    const server = app(repo);
    for (const payload of [{}, { show_activity: 'yes' }, { show_activity: true, admin: true }, { message_permission: 'nobody' }]) {
      const response = await server.inject({ method: 'PATCH', url: '/v1/community/settings', headers, payload });
      expect(response.statusCode).toBe(400);
    }
    expect(repo.updateSettings).not.toHaveBeenCalled();
    await server.close();
  });

  it('returns the status of a direct chat', async () => {
    const repo = repository();
    const server = app(repo);
    const response = await server.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/status`, headers });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      read_state: { last_read_by_others_at: READ_AT },
      peer_activity: { last_active_at: ACTIVE_AT },
    });
    expect(repo.visibleActivity).toHaveBeenCalledWith(me.id, [peer]);
    await server.close();
  });

  it('shows no activity in groups, requests and blocked chats or when the peer is not visible', async () => {
    for (const row of [readState({ type: 'group', peer_id: null }), readState({ is_request: true }), readState({ blocked: true })]) {
      const repo = repository({ getReadState: vi.fn(async () => row) });
      const server = app(repo);
      const response = await server.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/status`, headers });
      expect(response.json().peer_activity).toBeNull();
      expect(repo.visibleActivity).not.toHaveBeenCalled();
      await server.close();
    }

    const hidden = app(repository({ visibleActivity: vi.fn(async () => new Map()) }));
    const response = await hidden.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/status`, headers });
    expect(response.json().peer_activity).toBeNull();
    await hidden.close();
  });

  it('answers 404 for non-members and invalid ids', async () => {
    const server = app(repository({ getReadState: vi.fn(async () => null) }));
    expect((await server.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/status`, headers })).statusCode).toBe(404);
    expect((await server.inject({ method: 'GET', url: '/v1/conversations/not-a-uuid/status', headers })).statusCode).toBe(400);
    await server.close();
  });

  it('adds peer_active_at to direct chats in the list and survives lookup failures', async () => {
    const direct = { id: conversationId, type: 'direct', peer: { id: peer, username: 'bravo', avatar_url: null } };
    const group = { id: '44444444-4444-4444-8444-444444444444', type: 'group', peer: null };
    const conversationService = {
      listConversations: vi.fn(async () => ({ conversations: [direct, group], next_cursor: null })),
    } as unknown as ConversationService;

    const server = app(repository(), { conversationService });
    const response = await server.inject({ method: 'GET', url: '/v1/conversations', headers });
    expect(response.statusCode).toBe(200);
    expect(response.json().conversations[0].peer_active_at).toBe(ACTIVE_AT);
    expect(response.json().conversations[1]).not.toHaveProperty('peer_active_at');
    await server.close();

    const failing = app(repository({ visibleActivity: vi.fn(async () => { throw new Error('relation does not exist'); }) }), { conversationService });
    const fallback = await failing.inject({ method: 'GET', url: '/v1/conversations', headers });
    expect(fallback.statusCode).toBe(200);
    expect(fallback.json().conversations[0].peer_active_at).toBeNull();
    await failing.close();
  });
});
