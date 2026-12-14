import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../src/errors/appError.js';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { ConversationRepository, ConversationRow, MessageRow } from '../src/modules/community/conversationRepository.js';
import { createConversationService } from '../src/modules/community/conversationService.js';
import { decodeCursor, encodeCursor } from '../src/modules/community/cursor.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const peerId = '22222222-2222-4222-8222-222222222222';
const conversationId = '33333333-3333-4333-8333-333333333333';
const messageId = '44444444-4444-4444-8444-444444444444';
const videoId = '55555555-5555-4555-8555-555555555555';
const verify: AuthTokenVerifier = async (token) => token === 'me' ? me : null;
const headers = { authorization: 'Bearer me' };

const conversationRow: ConversationRow = {
  id: conversationId,
  type: 'direct',
  title: null,
  created_at: '2026-12-01 10:00:00+00',
  sort_at: '2026-12-01 10:05:00.123456+00',
  my_role: 'member',
  muted_until: null,
  member_count: 2,
  unread_count: 150,
  can_send: true,
  peer_id: peerId,
  peer_username: 'bravo',
  peer_avatar_path: 'p/a.png',
  last_message: {
    id: messageId, kind: 'text', body: 'Hi', sender_id: peerId, created_at: '2026-12-01 10:05:00.123456+00', deleted: false, system_event: null,
  },
};

function messageRow(overrides: Partial<MessageRow> = {}): MessageRow {
  return {
    id: messageId,
    conversation_id: conversationId,
    sender_id: me.id,
    sender_username: 'alpha',
    kind: 'text',
    body: 'Hallo',
    video_id: null,
    video_title: null,
    video_thumbnail_url: null,
    video_available: false,
    post_id: null,
    system_event: null,
    client_message_id: 'client-0001',
    created_at: '2026-12-01 10:05:00.123456+00',
    deleted: false,
    ...overrides,
  };
}

function repository(overrides: Partial<ConversationRepository> = {}): ConversationRepository {
  return {
    listConversations: vi.fn(async () => [conversationRow]),
    getConversation: vi.fn(async () => conversationRow),
    listMembers: vi.fn(async () => [
      { id: me.id, username: 'alpha', avatar_path: null, role: 'member' as const, joined_at: 't' },
      { id: peerId, username: 'bravo', avatar_path: 'p/a.png', role: 'member' as const, joined_at: 't' },
    ]),
    countUnread: vi.fn(async () => 5),
    isActiveMember: vi.fn(async () => true),
    listMessages: vi.fn(async () => [messageRow()]),
    getMessage: vi.fn(async () => messageRow()),
    getOrCreateDirect: vi.fn(async () => conversationId),
    openMessageRequest: vi.fn(async () => conversationId),
    sendMessage: vi.fn(async () => ({ message_id: messageId, inserted: true })),
    sendPostShare: vi.fn(async () => ({ message_id: messageId, inserted: true })),
    sendStoryReply: vi.fn(async () => ({ message_id: messageId, inserted: true })),
    listRequests: vi.fn(async () => []),
    countRequests: vi.fn(async () => 0),
    openStoryRequest: vi.fn(async () => conversationId),
    respondRequest: vi.fn(async () => 'accepted' as const),
    markRead: vi.fn(async () => undefined),
    setMute: vi.fn(async () => undefined),
    deleteMessage: vi.fn(async () => conversationId),
    createGroup: vi.fn(async () => conversationId),
    renameGroup: vi.fn(async () => undefined),
    addGroupMembers: vi.fn(async () => 1),
    removeGroupMember: vi.fn(async () => undefined),
    leaveConversation: vi.fn(async () => undefined),
    changesCursor: vi.fn(async () => '2026-12-01 10:06:00.000001+00'),
    listChanges: vi.fn(async () => []),
    setReaction: vi.fn(async () => ({ changed: true, sender_id: peerId })),
    removeReaction: vi.fn(async () => true),
    listReactions: vi.fn(async () => []),
    hideMessage: vi.fn(async () => true),
    editMessage: vi.fn(async () => ({ changed: true })),
    forwardMessage: vi.fn(async () => ({ message_id: messageId, inserted: true })),
    setPin: vi.fn(async () => ({ changed: true })),
    listPins: vi.fn(async () => []),
    setMemberRole: vi.fn(async () => ({ changed: true })),
    setNotifyLevel: vi.fn(async () => true),
    listPinnedConversations: vi.fn(async () => []),
    archiveSummary: vi.fn(async () => ({ count: 0, unread: 0 })),
    setChatState: vi.fn(async () => ({ pinned: true, archived: false })),
    releaseRecalledImages: vi.fn(async () => []),
    markVoicePlayed: vi.fn(async () => true),
    sendGif: vi.fn(async () => ({ message_id: messageId, inserted: true })),
    ...overrides,
  };
}

const signAvatars = vi.fn(async (paths: Array<string | null | undefined>) => new Map(
  paths.filter((path): path is string => Boolean(path)).map((path) => [path, `https://signed/${path}`]),
));

function app(repo: ConversationRepository, options: { communityEnabled?: boolean; rateLimitDisabled?: boolean } = {}) {
  return buildApp({
    authTokenVerifier: verify,
    communityEnabled: options.communityEnabled ?? true,
    rateLimit: { disabled: options.rateLimitDisabled ?? true },
    conversationService: createConversationService(repo, signAvatars),
  });
}

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
const ROUTES: Array<[Method, string]> = [
  ['GET', '/v1/conversations'],
  ['GET', '/v1/conversations/unread-count'],
  ['POST', '/v1/conversations/direct'],
  ['GET', `/v1/conversations/${conversationId}`],
  ['PATCH', `/v1/conversations/${conversationId}/membership`],
  ['POST', `/v1/conversations/${conversationId}/read`],
  ['GET', `/v1/conversations/${conversationId}/messages`],
  ['POST', `/v1/conversations/${conversationId}/messages`],
  ['DELETE', `/v1/conversations/${conversationId}/messages/${messageId}`],
  ['POST', '/v1/conversations/group'],
  ['PATCH', `/v1/conversations/${conversationId}`],
  ['POST', `/v1/conversations/${conversationId}/members`],
  ['DELETE', `/v1/conversations/${conversationId}/members/${peerId}`],
  ['POST', `/v1/conversations/${conversationId}/leave`],
];

describe('community conversations API', () => {
  it.each(ROUTES)('requires auth for %s %s', async (method, url) => {
    const server = app(repository());
    expect((await server.inject({ method, url })).statusCode).toBe(401);
    await server.close();
  });

  it.each(ROUTES)('is hidden behind the kill switch: %s %s', async (method, url) => {
    const server = app(repository(), { communityEnabled: false });
    expect((await server.inject({ method, url, headers })).statusCode).toBe(404);
    await server.close();
  });

  it('lists conversations with capped unread counts, peers and a keyset cursor', async () => {
    const repo = repository({ listConversations: vi.fn(async () => [conversationRow, { ...conversationRow, id: peerId }]) });
    const server = app(repo);
    const response = await server.inject({ method: 'GET', url: '/v1/conversations?limit=1', headers });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(repo.listConversations).toHaveBeenCalledWith(me.id, null, 2, undefined);
    expect(body.conversations).toHaveLength(1);
    expect(body.conversations[0]).toMatchObject({
      id: conversationId,
      unread_count: 99,
      muted: false,
      can_send: true,
      peer: { id: peerId, username: 'bravo', avatar_url: 'https://signed/p/a.png' },
      last_message: { body_preview: 'Hi', kind: 'text' },
    });
    expect(decodeCursor(body.next_cursor)).toEqual({ t: conversationRow.sort_at, id: conversationId });
    await server.close();
  });

  it('passes a decoded cursor and rejects tampered ones', async () => {
    const repo = repository();
    const server = app(repo);
    const cursor = encodeCursor({ t: conversationRow.sort_at, id: conversationId });
    await server.inject({ method: 'GET', url: `/v1/conversations?cursor=${cursor}`, headers });
    expect(repo.listConversations).toHaveBeenCalledWith(me.id, { t: conversationRow.sort_at, id: conversationId }, 21, undefined);
    const bad = await server.inject({ method: 'GET', url: '/v1/conversations?cursor=abc', headers });
    expect(bad.json().error.code).toBe('INVALID_CURSOR');
    await server.close();
  });

  it('returns unread totals', async () => {
    const server = app(repository({ countUnread: vi.fn(async () => 5000) }));
    const response = await server.inject({ method: 'GET', url: '/v1/conversations/unread-count', headers });
    expect(response.json()).toEqual({ unread_count: 999 });
    await server.close();
  });

  it('opens a direct conversation with members', async () => {
    const repo = repository();
    const server = app(repo);
    const response = await server.inject({ method: 'POST', url: '/v1/conversations/direct', headers, payload: { user_id: peerId } });
    expect(response.statusCode).toBe(200);
    expect(repo.openMessageRequest).toHaveBeenCalledWith(me.id, peerId);
    expect(response.json().conversation.members).toHaveLength(2);
    await server.close();
  });

  it.each([
    ['GRNFR', 403, 'NOT_FRIENDS'],
    ['GRBLK', 403, 'USER_BLOCKED'],
    ['P0002', 404, 'USER_NOT_FOUND'],
    ['GRTOS', 403, 'COMMUNITY_TERMS_REQUIRED'],
    ['GRNMA', 403, 'MESSAGES_NOT_ALLOWED'],
    ['GRRLM', 429, 'RATE_LIMITED'],
  ])('maps direct conversation errors %s', async (code, status, appCode) => {
    const server = app(repository({ openMessageRequest: vi.fn(async () => { throw { code }; }) }));
    const response = await server.inject({ method: 'POST', url: '/v1/conversations/direct', headers, payload: { user_id: peerId } });
    expect(response.statusCode).toBe(status);
    expect(response.json().error.code).toBe(appCode);
    await server.close();
  });

  it('returns 404 for conversations I am not a member of', async () => {
    const repo = repository({ getConversation: vi.fn(async () => null), isActiveMember: vi.fn(async () => false) });
    const server = app(repo);
    expect((await server.inject({ method: 'GET', url: `/v1/conversations/${conversationId}`, headers })).json().error.code).toBe('CONVERSATION_NOT_FOUND');
    const messages = await server.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/messages`, headers });
    expect(messages.statusCode).toBe(404);
    expect(repo.listMessages).not.toHaveBeenCalled();
    await server.close();
  });

  it('pages messages backwards and forwards with cursors', async () => {
    const older = messageRow({ id: peerId, created_at: '2026-12-01 10:04:00+00' });
    const repo = repository({ listMessages: vi.fn(async () => [messageRow(), older]) });
    const server = app(repo);

    const latest = await server.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/messages?limit=1`, headers });
    const body = latest.json();
    expect(repo.listMessages).toHaveBeenLastCalledWith(me.id, conversationId, { direction: 'latest', cursor: null }, 2);
    expect(body.messages).toHaveLength(1);
    expect(body.next_cursor).toBe(body.messages[0].cursor);
    expect(decodeCursor(body.messages[0].cursor)).toEqual({ t: '2026-12-01 10:05:00.123456+00', id: messageId });

    await server.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/messages?before=${body.next_cursor}`, headers });
    expect(repo.listMessages).toHaveBeenLastCalledWith(me.id, conversationId, { direction: 'before', cursor: decodeCursor(body.next_cursor) }, 31);

    await server.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/messages?after=${body.next_cursor}`, headers });
    expect(repo.listMessages).toHaveBeenLastCalledWith(me.id, conversationId, { direction: 'after', cursor: decodeCursor(body.next_cursor) }, 31);

    const both = await server.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/messages?before=${body.next_cursor}&after=${body.next_cursor}`, headers });
    expect(both.statusCode).toBe(400);
    await server.close();
  });

  it('maps deleted messages and unavailable videos without leaking content', async () => {
    const repo = repository({
      listMessages: vi.fn(async () => [
        messageRow({ deleted: true, body: 'should not leak' }),
        messageRow({ id: peerId, kind: 'video_share', body: null, video_id: videoId, video_title: 'Secret', video_available: false }),
      ]),
    });
    const server = app(repo);
    const response = await server.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/messages`, headers });
    const [deleted, video] = response.json().messages;
    expect(deleted).toMatchObject({ body: null, deleted: true });
    expect(video.video).toEqual({ id: videoId, title: null, thumbnail_url: null, available: false });
    await server.close();
  });

  it('sends text messages: 201 on insert and 200 on idempotent replay', async () => {
    const repo = repository();
    const server = app(repo);
    const payload = { client_message_id: 'client-0001', kind: 'text', body: '  Hallo  ' };
    const created = await server.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/messages`, headers, payload });
    expect(created.statusCode).toBe(201);
    expect(repo.sendMessage).toHaveBeenCalledWith(me.id, conversationId, { client_message_id: 'client-0001', kind: 'text', body: 'Hallo' });
    expect(created.json().message).toMatchObject({ id: messageId, body: 'Hallo', client_message_id: 'client-0001' });

    const replayServer = app(repository({ sendMessage: vi.fn(async () => ({ message_id: messageId, inserted: false })) }));
    const replay = await replayServer.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/messages`, headers, payload });
    expect(replay.statusCode).toBe(200);
    await server.close();
    await replayServer.close();
  });

  it.each([
    [{ client_message_id: 'client-0001', kind: 'text', body: '   ' }],
    [{ client_message_id: 'client-0001', kind: 'text', body: 'x'.repeat(2001) }],
    [{ client_message_id: 'short', kind: 'text', body: 'Hi' }],
    [{ client_message_id: 'client-0001', kind: 'system', body: 'Hi' }],
    [{ client_message_id: 'client-0001', kind: 'text', body: 'Hi', video_id: videoId }],
    [{ client_message_id: 'client-0001', kind: 'video_share' }],
  ])('rejects invalid message payloads %#', async (payload) => {
    const repo = repository();
    const server = app(repo);
    const response = await server.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/messages`, headers, payload });
    expect(response.statusCode).toBe(400);
    expect(repo.sendMessage).not.toHaveBeenCalled();
    await server.close();
  });

  it.each([
    ['GRNFR', 403, 'NOT_FRIENDS'],
    ['GRBLK', 403, 'USER_BLOCKED'],
    ['GRRLM', 429, 'RATE_LIMITED'],
    ['GRVID', 404, 'VIDEO_NOT_FOUND'],
    ['GRSUS', 403, 'COMMUNITY_SUSPENDED'],
    ['P0002', 404, 'CONVERSATION_NOT_FOUND'],
    ['23505', 409, 'MESSAGE_CONFLICT'],
  ])('maps send error %s', async (code, status, appCode) => {
    const server = app(repository({ sendMessage: vi.fn(async () => { throw { code, message: 'internal' }; }) }));
    const response = await server.inject({
      method: 'POST',
      url: `/v1/conversations/${conversationId}/messages`,
      headers,
      payload: { client_message_id: 'client-0001', kind: 'text', body: 'Hi' },
    });
    expect(response.statusCode).toBe(status);
    expect(response.json().error.code).toBe(appCode);
    expect(response.body).not.toContain('internal');
    await server.close();
  });

  it('rate limits sending at 30 messages per minute', async () => {
    const server = app(repository(), { rateLimitDisabled: false });
    const send = () => server.inject({
      method: 'POST',
      url: `/v1/conversations/${conversationId}/messages`,
      headers,
      payload: { client_message_id: 'client-0001', kind: 'text', body: 'Hi' },
    });
    for (let index = 0; index < 30; index += 1) expect((await send()).statusCode).toBe(201);
    expect((await send()).statusCode).toBe(429);
    await server.close();
  });

  it('marks read, mutes and deletes', async () => {
    const repo = repository();
    const server = app(repo);
    expect((await server.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/read`, headers, payload: { message_id: messageId } })).statusCode).toBe(204);
    expect(repo.markRead).toHaveBeenCalledWith(me.id, conversationId, messageId);

    const forever = await server.inject({ method: 'PATCH', url: `/v1/conversations/${conversationId}/membership`, headers, payload: { muted_until: 'forever' } });
    expect(forever.json()).toEqual({ membership: { muted_until: 'infinity', notify_level: 'off' } });
    expect(repo.setMute).toHaveBeenCalledWith(me.id, conversationId, 'infinity');
    const unmute = await server.inject({ method: 'PATCH', url: `/v1/conversations/${conversationId}/membership`, headers, payload: { muted_until: null } });
    expect(unmute.statusCode).toBe(200);
    expect((await server.inject({ method: 'PATCH', url: `/v1/conversations/${conversationId}/membership`, headers, payload: { muted_until: 'tomorrow' } })).statusCode).toBe(400);

    expect((await server.inject({ method: 'DELETE', url: `/v1/conversations/${conversationId}/messages/${messageId}`, headers })).statusCode).toBe(204);
    expect(repo.deleteMessage).toHaveBeenCalledWith(me.id, messageId);
    await server.close();
  });

  it('rejects deleting a message through another conversation id', async () => {
    const server = app(repository({ deleteMessage: vi.fn(async () => peerId) }));
    const response = await server.inject({ method: 'DELETE', url: `/v1/conversations/${conversationId}/messages/${messageId}`, headers });
    expect(response.statusCode).toBe(404);
    await server.close();
  });

  describe('groups', () => {
    const groupRow = { ...conversationRow, type: 'group' as const, title: 'Gym Crew', peer_id: null, peer_username: null, peer_avatar_path: null, my_role: 'owner' as const };

    it('creates a group and returns details with members', async () => {
      const repo = repository({ getConversation: vi.fn(async () => groupRow) });
      const server = app(repo);
      const response = await server.inject({ method: 'POST', url: '/v1/conversations/group', headers, payload: { title: '  Gym Crew ', member_ids: [peerId] } });
      expect(response.statusCode).toBe(201);
      expect(repo.createGroup).toHaveBeenCalledWith(me.id, 'Gym Crew', [peerId]);
      expect(response.json().conversation).toMatchObject({ type: 'group', title: 'Gym Crew', my_role: 'owner', peer: null });
      await server.close();
    });

    it.each([
      [{ title: '', member_ids: [peerId] }],
      [{ title: 'x'.repeat(51), member_ids: [peerId] }],
      [{ title: 'Gym', member_ids: [] }],
      [{ title: 'Gym', member_ids: Array.from({ length: 20 }, () => peerId) }],
      [{ title: 'Gym', member_ids: ['nope'] }],
    ])('validates group creation input %#', async (payload) => {
      const repo = repository();
      const server = app(repo);
      expect((await server.inject({ method: 'POST', url: '/v1/conversations/group', headers, payload })).statusCode).toBe(400);
      expect(repo.createGroup).not.toHaveBeenCalled();
      await server.close();
    });

    it.each([
      ['GRNFR', 403, 'NOT_FRIENDS'],
      ['GRBLK', 403, 'USER_BLOCKED'],
      ['GRLIM', 409, 'GROUP_MEMBER_LIMIT'],
      ['GRRLM', 429, 'RATE_LIMITED'],
      ['P0002', 404, 'USER_NOT_FOUND'],
    ])('maps group creation error %s', async (code, status, appCode) => {
      const server = app(repository({ createGroup: vi.fn(async () => { throw { code }; }) }));
      const response = await server.inject({ method: 'POST', url: '/v1/conversations/group', headers, payload: { title: 'Gym', member_ids: [peerId] } });
      expect(response.statusCode).toBe(status);
      expect(response.json().error.code).toBe(appCode);
      await server.close();
    });

    it('renames, adds, removes and leaves', async () => {
      const repo = repository({ getConversation: vi.fn(async () => groupRow) });
      const server = app(repo);
      expect((await server.inject({ method: 'PATCH', url: `/v1/conversations/${conversationId}`, headers, payload: { title: 'Morning' } })).statusCode).toBe(200);
      expect(repo.renameGroup).toHaveBeenCalledWith(me.id, conversationId, 'Morning');
      expect((await server.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/members`, headers, payload: { user_ids: [peerId] } })).statusCode).toBe(200);
      expect(repo.addGroupMembers).toHaveBeenCalledWith(me.id, conversationId, [peerId]);
      expect((await server.inject({ method: 'DELETE', url: `/v1/conversations/${conversationId}/members/${peerId}`, headers })).statusCode).toBe(204);
      expect(repo.removeGroupMember).toHaveBeenCalledWith(me.id, conversationId, peerId);
      expect((await server.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/leave`, headers })).statusCode).toBe(204);
      expect(repo.leaveConversation).toHaveBeenCalledWith(me.id, conversationId);
      await server.close();
    });

    it.each([
      ['GRFOR', 403, 'CONVERSATION_FORBIDDEN'],
      ['P0002', 404, 'CONVERSATION_NOT_FOUND'],
      ['22023', 400, 'BAD_REQUEST'],
    ])('maps group change error %s', async (code, status, appCode) => {
      const server = app(repository({ renameGroup: vi.fn(async () => { throw { code }; }), leaveConversation: vi.fn(async () => { throw { code }; }) }));
      const rename = await server.inject({ method: 'PATCH', url: `/v1/conversations/${conversationId}`, headers, payload: { title: 'X' } });
      expect(rename.statusCode).toBe(status);
      expect(rename.json().error.code).toBe(appCode);
      const leave = await server.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/leave`, headers });
      expect(leave.statusCode).toBe(status);
      await server.close();
    });

    it('does not add members to conversations I am not part of', async () => {
      const repo = repository({ isActiveMember: vi.fn(async () => false) });
      const server = app(repo);
      const response = await server.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/members`, headers, payload: { user_ids: [peerId] } });
      expect(response.statusCode).toBe(404);
      expect(repo.addGroupMembers).not.toHaveBeenCalled();
      await server.close();
    });

    it('rate limits group creation at 10 per day', async () => {
      const server = app(repository({ getConversation: vi.fn(async () => groupRow) }), { rateLimitDisabled: false });
      const create = () => server.inject({ method: 'POST', url: '/v1/conversations/group', headers, payload: { title: 'Gym', member_ids: [peerId] } });
      for (let index = 0; index < 10; index += 1) expect((await create()).statusCode).toBe(201);
      expect((await create()).statusCode).toBe(429);
      await server.close();
    });
  });
});

describe('message requests (S18b)', () => {
  const incoming = { ...conversationRow, can_send: false, request_status: 'pending' as const, request_from: peerId };

  it('lists incoming requests with their count', async () => {
    const repo = repository({ listRequests: vi.fn(async () => [incoming]), countRequests: vi.fn(async () => 1) });
    const response = await app(repo).inject({ method: 'GET', url: '/v1/conversations/requests', headers });
    expect(response.statusCode).toBe(200);
    expect(response.json().count).toBe(1);
    expect(response.json().conversations[0]).toMatchObject({ id: conversationId, can_send: false, request: { status: 'pending', from_me: false } });
    expect(repo.listRequests).toHaveBeenCalledWith(me.id, 100);
  });

  it('marks ordinary chats, own requests and hides a decline from the sender', async () => {
    const own = { ...conversationRow, request_status: 'declined' as const, request_from: me.id, request_remaining: 2, request_closed: false };
    const repo = repository({ listConversations: vi.fn(async () => [conversationRow, own]) });
    const list = (await app(repo).inject({ method: 'GET', url: '/v1/conversations', headers })).json().conversations;
    expect(list[0].request).toBeNull();
    expect(list[1].request).toEqual({ status: 'pending', from_me: true, remaining: 2, closed: false });
  });

  it('accepts and declines; unknown requests answer 404', async () => {
    const repo = repository();
    const accepted = await app(repo).inject({ method: 'POST', url: `/v1/conversations/${conversationId}/request/accept`, headers });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json().conversation.id).toBe(conversationId);
    expect(repo.respondRequest).toHaveBeenCalledWith(me.id, conversationId, true);

    const declined = await app(repo).inject({ method: 'POST', url: `/v1/conversations/${conversationId}/request/decline`, headers });
    expect(declined.statusCode).toBe(204);
    expect(repo.respondRequest).toHaveBeenLastCalledWith(me.id, conversationId, false);

    const missing = repository({ respondRequest: vi.fn(async () => { throw Object.assign(new Error('x'), { code: 'P0002' }); }) });
    const response = await app(missing).inject({ method: 'POST', url: `/v1/conversations/${conversationId}/request/accept`, headers });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('MESSAGE_REQUEST_NOT_FOUND');
  });

  it('stays behind the community switch', async () => {
    const response = await app(repository(), { communityEnabled: false }).inject({ method: 'GET', url: '/v1/conversations/requests', headers });
    expect(response.statusCode).toBe(404);
  });
});

describe('B2b: edit, forward, pin, roles, notify level', () => {
  const other = '66666666-6666-4666-8666-666666666666';
  const messageUrl = `/v1/conversations/${conversationId}/messages/${messageId}`;

  function appWithPush(repo: ConversationRepository) {
    const notifyNewMessage = vi.fn(async () => undefined);
    const server = buildApp({
      authTokenVerifier: verify,
      communityEnabled: true,
      rateLimit: { disabled: true },
      conversationService: createConversationService(repo, signAvatars),
      communityNotifier: { notifyNewMessage } as never,
    } as Parameters<typeof buildApp>[0]);
    return { server, notifyNewMessage };
  }

  it.each([
    ['PATCH', messageUrl],
    ['POST', `${messageUrl}/forward`],
    ['PUT', `/v1/conversations/${conversationId}/pins`],
    ['DELETE', `/v1/conversations/${conversationId}/pins/${messageId}`],
    ['PATCH', `/v1/conversations/${conversationId}/members/${peerId}`],
  ] as const)('requires auth for %s %s', async (method, url) => {
    expect((await app(repository()).inject({ method, url })).statusCode).toBe(401);
  });

  it('edits and returns the message with "edited"', async () => {
    const repo = repository({ getMessage: vi.fn(async () => messageRow({ body: 'Neu', edited: true, updated_at: '2026-12-01 10:06:00+00' })) });
    const response = await app(repo).inject({ method: 'PATCH', url: messageUrl, headers, payload: { body: '  Neu ' } });
    expect(response.statusCode).toBe(200);
    expect(response.json().message).toMatchObject({ body: 'Neu', edited: true, forwarded: false });
    expect(repo.editMessage).toHaveBeenCalledWith(me.id, conversationId, messageId, 'Neu');
  });

  it('maps the closed edit window and validates the body', async () => {
    const late = repository({ editMessage: vi.fn(async () => { throw Object.assign(new Error('x'), { code: 'GREDT' }); }) });
    const response = await app(late).inject({ method: 'PATCH', url: messageUrl, headers, payload: { body: 'Zu spät' } });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('EDIT_WINDOW_OVER');
    for (const payload of [{ body: '' }, { body: 'x'.repeat(2001) }, { body: 'ok', extra: true }]) {
      expect((await app(repository()).inject({ method: 'PATCH', url: messageUrl, headers, payload })).statusCode).toBe(400);
    }
  });

  it('forwards per chat, pushes only new messages and reports refusals', async () => {
    const forwardMessage = vi.fn(async (_user: string, _message: string, target: string) => {
      if (target === other) throw Object.assign(new Error('x'), { code: 'GRBLK' });
      return { message_id: '77777777-7777-4777-8777-777777777777', inserted: true };
    });
    const repo = repository({ getMessage: vi.fn(async () => messageRow()), forwardMessage });
    const { server, notifyNewMessage } = appWithPush(repo);
    const response = await server.inject({
      method: 'POST', url: `${messageUrl}/forward`, headers, payload: { targets: [
        { conversation_id: peerId, client_message_id: 'client-fw-0001' },
        { conversation_id: other, client_message_id: 'client-fw-0002' },
      ] },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().results).toEqual([
      { conversation_id: peerId, status: 'sent', message_id: '77777777-7777-4777-8777-777777777777' },
      { conversation_id: other, status: 'failed', error_code: 'USER_BLOCKED' },
    ]);
    expect(notifyNewMessage).toHaveBeenCalledTimes(1);
  });

  it('limits forwarding to 5 distinct chats and forwardable messages', async () => {
    const target = (index: number, id = `0000000${index}-0000-4000-8000-000000000000`) => ({ conversation_id: id, client_message_id: `client-fw-000${index}` });
    const tooMany = { targets: [1, 2, 3, 4, 5, 6].map((index) => target(index)) };
    const twice = { targets: [target(1, peerId), target(2, peerId)] };
    for (const payload of [tooMany, twice, { targets: [] }]) {
      expect((await app(repository()).inject({ method: 'POST', url: `${messageUrl}/forward`, headers, payload })).statusCode).toBe(400);
    }
    const story = repository({ getMessage: vi.fn(async () => messageRow({ kind: 'story_reply' })) });
    const refused = await app(story).inject({ method: 'POST', url: `${messageUrl}/forward`, headers, payload: { targets: [target(1, peerId)] } });
    expect(refused.statusCode).toBe(400);
    expect(story.forwardMessage).not.toHaveBeenCalled();
  });

  it('pins and unpins and returns the pin bar', async () => {
    const pins = [{ message_id: messageId, pinned_at: '2026-12-01 10:07:00+00', sender_id: peerId, sender_username: 'bravo', kind: 'text' as const, body: 'Merken' }];
    const repo = repository({ listPins: vi.fn(async () => pins) });
    const pinned = await app(repo).inject({ method: 'PUT', url: `/v1/conversations/${conversationId}/pins`, headers, payload: { message_id: messageId } });
    expect(pinned.statusCode).toBe(200);
    expect(pinned.json().pinned_messages).toEqual([{ message_id: messageId, pinned_at: '2026-12-01 10:07:00+00', sender: { id: peerId, username: 'bravo' }, kind: 'text', body: 'Merken' }]);
    expect(repo.setPin).toHaveBeenCalledWith(me.id, conversationId, messageId, true);

    await app(repo).inject({ method: 'DELETE', url: `/v1/conversations/${conversationId}/pins/${messageId}`, headers });
    expect(repo.setPin).toHaveBeenLastCalledWith(me.id, conversationId, messageId, false);

    const forbidden = repository({ setPin: vi.fn(async () => { throw Object.assign(new Error('x'), { code: 'GRFOR' }); }) });
    const response = await app(forbidden).inject({ method: 'PUT', url: `/v1/conversations/${conversationId}/pins`, headers, payload: { message_id: messageId } });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.message).toBe('Only group admins can pin messages.');
  });

  it('changes member roles (owner only, admin or member)', async () => {
    const repo = repository();
    const response = await app(repo).inject({ method: 'PATCH', url: `/v1/conversations/${conversationId}/members/${peerId}`, headers, payload: { role: 'admin' } });
    expect(response.statusCode).toBe(200);
    expect(repo.setMemberRole).toHaveBeenCalledWith(me.id, conversationId, peerId, 'admin');
    const owner = await app(repo).inject({ method: 'PATCH', url: `/v1/conversations/${conversationId}/members/${peerId}`, headers, payload: { role: 'owner' } });
    expect(owner.statusCode).toBe(400);
  });

  it('sets the notification level and shows it on the chat', async () => {
    const repo = repository({ getConversation: vi.fn(async () => ({ ...conversationRow, notify_level: 'mentions' as const })) });
    const response = await app(repo).inject({ method: 'PATCH', url: `/v1/conversations/${conversationId}/membership`, headers, payload: { notify_level: 'mentions' } });
    expect(response.json()).toEqual({ membership: { muted_until: null, notify_level: 'mentions' } });
    expect(repo.setNotifyLevel).toHaveBeenCalledWith(me.id, conversationId, 'mentions');
    const chat = await app(repo).inject({ method: 'GET', url: `/v1/conversations/${conversationId}`, headers });
    expect(chat.json().conversation).toMatchObject({ notify_level: 'mentions', pinned_messages: [] });

    const outsider = repository({ setNotifyLevel: vi.fn(async () => false) });
    expect((await app(outsider).inject({ method: 'PATCH', url: `/v1/conversations/${conversationId}/membership`, headers, payload: { notify_level: 'off' } })).statusCode).toBe(404);
    expect((await app(repo).inject({ method: 'PATCH', url: `/v1/conversations/${conversationId}/membership`, headers, payload: { notify_level: 'loud' } })).statusCode).toBe(400);
  });
});

describe('B3: pinned and archived chats', () => {
  const stateUrl = `/v1/conversations/${conversationId}/state`;
  const pinnedRow = { ...conversationRow, id: other(), pinned_at: '2026-12-01 11:00:00+00' };

  function other() {
    return '77777777-7777-4777-8777-777777777777';
  }

  it('keeps the old list without view and reports pinned/archived per chat', async () => {
    const repo = repository({ listConversations: vi.fn(async () => [{ ...conversationRow, archived: true }]) });
    const response = await app(repo).inject({ method: 'GET', url: '/v1/conversations', headers });
    expect(repo.listPinnedConversations).not.toHaveBeenCalled();
    expect(repo.archiveSummary).not.toHaveBeenCalled();
    expect(response.json().archive).toBeUndefined();
    expect(response.json().conversations[0]).toMatchObject({ pinned: false, archived: true });
  });

  it('puts pinned chats on top of the first main page and adds the archive row', async () => {
    const repo = repository({
      listConversations: vi.fn(async () => [conversationRow, { ...conversationRow, id: peerId }]),
      listPinnedConversations: vi.fn(async () => [pinnedRow]),
      archiveSummary: vi.fn(async () => ({ count: 4, unread: 1 })),
    });
    const response = await app(repo).inject({ method: 'GET', url: '/v1/conversations?view=main&limit=1', headers });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(repo.listConversations).toHaveBeenCalledWith(me.id, null, 2, 'main');
    expect(body.conversations.map((item: { id: string }) => item.id)).toEqual([other(), conversationId]);
    expect(body.conversations[0].pinned).toBe(true);
    expect(body.archive).toEqual({ count: 4, unread_chats: 1 });
    expect(decodeCursor(body.next_cursor)).toEqual({ t: conversationRow.sort_at, id: conversationId });
  });

  it('does not repeat pinned chats or the archive row on later pages and lists the archive', async () => {
    const repo = repository();
    const cursor = encodeCursor({ t: conversationRow.sort_at, id: conversationId });
    const next = await app(repo).inject({ method: 'GET', url: `/v1/conversations?view=main&cursor=${cursor}`, headers });
    expect(repo.listPinnedConversations).not.toHaveBeenCalled();
    expect(next.json().archive).toBeUndefined();
    await app(repo).inject({ method: 'GET', url: '/v1/conversations?view=archived', headers });
    expect(repo.listConversations).toHaveBeenLastCalledWith(me.id, null, 21, 'archived');
    expect(repo.archiveSummary).not.toHaveBeenCalled();
    expect((await app(repo).inject({ method: 'GET', url: '/v1/conversations?view=all', headers })).statusCode).toBe(400);
  });

  it('requires auth and validates the state body', async () => {
    expect((await app(repository()).inject({ method: 'PATCH', url: stateUrl })).statusCode).toBe(401);
    for (const payload of [{}, { pinned: 'yes' }, { archived: true, muted: true }]) {
      expect((await app(repository()).inject({ method: 'PATCH', url: stateUrl, headers, payload })).statusCode).toBe(400);
    }
  });

  it('pins and archives through the database function', async () => {
    const repo = repository({ setChatState: vi.fn(async () => ({ pinned: false, archived: true })) });
    const response = await app(repo).inject({ method: 'PATCH', url: stateUrl, headers, payload: { archived: true } });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ state: { pinned: false, archived: true } });
    expect(repo.setChatState).toHaveBeenCalledWith(me.id, conversationId, { archived: true });
  });

  it.each([
    ['GRPIN', 409, 'CHAT_PIN_LIMIT'],
    ['P0002', 404, 'CONVERSATION_NOT_FOUND'],
    ['22023', 400, 'BAD_REQUEST'],
  ])('maps chat state errors %s', async (code, status, appCode) => {
    const repo = repository({ setChatState: vi.fn(async () => { throw { code }; }) });
    const response = await app(repo).inject({ method: 'PATCH', url: stateUrl, headers, payload: { pinned: true } });
    expect(response.statusCode).toBe(status);
    expect(response.json().error.code).toBe(appCode);
  });
});

describe('B4: photo messages', () => {
  const url = `/v1/conversations/${conversationId}/messages`;
  const upload = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`;
  const image = (n: number, moderation_status: string, status = 'ready') => ({
    upload_id: upload(n), display_key: `d${n}`, thumb_key: `t${n}`, width: 800, height: 600, status, moderation_status,
  });
  const files = () => ({
    sign: vi.fn(async (keys: string[]) => new Map(keys.map((key) => [key, `https://r2/${key}`]))),
    remove: vi.fn(async () => undefined),
  });
  const photoApp = (repo: ConversationRepository, media = files()) => buildApp({
    authTokenVerifier: verify,
    communityEnabled: true,
    rateLimit: { disabled: true },
    conversationService: createConversationService(repo, signAvatars, null, null, media),
  });

  it.each([
    [{ client_message_id: 'client-0001', kind: 'image', upload_ids: [] }],
    [{ client_message_id: 'client-0001', kind: 'image', upload_ids: Array.from({ length: 11 }, (_, i) => upload(i)) }],
    [{ client_message_id: 'client-0001', kind: 'image', upload_ids: [upload(1), upload(1)] }],
    [{ client_message_id: 'client-0001', kind: 'image', upload_ids: ['not-a-uuid'] }],
    [{ client_message_id: 'client-0001', kind: 'image', upload_ids: [upload(1)], body: 'x'.repeat(1001) }],
  ])('rejects invalid photo payloads %#', async (payload) => {
    const repo = repository();
    const response = await photoApp(repo).inject({ method: 'POST', url, headers, payload });
    expect(response.statusCode).toBe(400);
    expect(repo.sendMessage).not.toHaveBeenCalled();
  });

  it('sends an album and returns signed photos with states, caption and an old-build body', async () => {
    const row = messageRow({
      kind: 'image', body: null,
      images: [image(1, 'approved'), image(2, 'pending_review'), image(3, 'blocked')],
    });
    const repo = repository({ getMessage: vi.fn(async () => row) });
    const media = files();
    const response = await photoApp(repo, media).inject({
      method: 'POST', url, headers,
      payload: { client_message_id: 'client-0001', kind: 'image', upload_ids: [upload(1), upload(2), upload(3)] },
    });
    expect(response.statusCode).toBe(201);
    expect(repo.sendMessage).toHaveBeenCalledWith(me.id, conversationId, expect.objectContaining({
      kind: 'image', upload_ids: [upload(1), upload(2), upload(3)],
    }));
    const message = response.json().message;
    expect(message).toMatchObject({ kind: 'image', body: '📷 3 Fotos', caption: null });
    expect(message.images).toEqual([
      { id: upload(1), url: 'https://r2/d1', thumb_url: 'https://r2/t1', width: 800, height: 600, state: 'visible' },
      { id: upload(2), url: 'https://r2/d2', thumb_url: 'https://r2/t2', width: 800, height: 600, state: 'sensitive' },
      { id: upload(3), url: null, thumb_url: null, width: 800, height: 600, state: 'removed' },
    ]);
    expect(media.sign.mock.calls[0]![0]).not.toContain('d3');
  });

  it('maps unusable photos to CHAT_IMAGE_UNUSABLE', async () => {
    const repo = repository({ sendMessage: vi.fn(async () => { throw { code: 'GRIMG' }; }) });
    const response = await photoApp(repo).inject({
      method: 'POST', url, headers, payload: { client_message_id: 'client-0001', kind: 'image', upload_ids: [upload(1)] },
    });
    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe('CHAT_IMAGE_UNUSABLE');
  });

  it('removes the files of a recalled photo message', async () => {
    const released = [{ id: upload(1), object_key: 'o1', display_key: 'd1', thumb_key: 't1' }];
    const repo = repository({ releaseRecalledImages: vi.fn(async () => released) });
    const media = files();
    const response = await photoApp(repo, media).inject({ method: 'DELETE', url: `${url}/${messageId}`, headers });
    expect(response.statusCode).toBeLessThan(300);
    expect(repo.releaseRecalledImages).toHaveBeenCalledWith(messageId);
    expect(media.remove).toHaveBeenCalledWith(released);
  });
});

describe('B5: voice messages', () => {
  const url = `/v1/conversations/${conversationId}/messages`;
  const uploadId = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
  const voice = (overrides: Record<string, unknown> = {}) => ({
    upload_id: uploadId, file_key: 'v1.m4a', status: 'ready', duration_ms: 12_400, waveform: [10, 80, 40],
    played_by_me: false, played_by_peer: true, ...overrides,
  });
  const files = () => ({
    sign: vi.fn(async (keys: string[]) => new Map(keys.map((key) => [key, `https://r2/${key}`]))),
    remove: vi.fn(async () => undefined),
  });
  const voiceApp = (repo: ConversationRepository, media = files()) => buildApp({
    authTokenVerifier: verify,
    communityEnabled: true,
    rateLimit: { disabled: true },
    conversationService: createConversationService(repo, signAvatars, null, null, media),
  });

  it.each([
    [{ client_message_id: 'client-0001', kind: 'voice' }],
    [{ client_message_id: 'client-0001', kind: 'voice', upload_id: 'nope' }],
    [{ client_message_id: 'client-0001', kind: 'voice', upload_id: uploadId, waveform: [101] }],
    [{ client_message_id: 'client-0001', kind: 'voice', upload_id: uploadId, waveform: Array(65).fill(1) }],
  ])('rejects invalid voice payloads %#', async (payload) => {
    const repo = repository();
    const response = await voiceApp(repo).inject({ method: 'POST', url, headers, payload });
    expect(response.statusCode).toBe(400);
    expect(repo.sendMessage).not.toHaveBeenCalled();
  });

  it('sends a recording and returns it signed with an old-build body', async () => {
    const repo = repository({ getMessage: vi.fn(async () => messageRow({ kind: 'voice', body: null, voice: voice() })) });
    const response = await voiceApp(repo).inject({
      method: 'POST', url, headers, payload: { client_message_id: 'client-0001', kind: 'voice', upload_id: uploadId, waveform: [10, 80, 40] },
    });
    expect(response.statusCode).toBe(201);
    expect(repo.sendMessage).toHaveBeenCalledWith(me.id, conversationId, expect.objectContaining({ kind: 'voice', upload_id: uploadId, waveform: [10, 80, 40] }));
    expect(response.json().message).toMatchObject({
      kind: 'voice', body: '🎤 Sprachnachricht (0:12)',
      voice: { id: uploadId, url: 'https://r2/v1.m4a', duration_ms: 12_400, waveform: [10, 80, 40], played: true },
    });
  });

  it('shows "played" from the viewer side and hides files that are not ready', async () => {
    const rows = [
      messageRow({ kind: 'voice', body: null, sender_id: peerId, voice: voice({ played_by_me: false, played_by_peer: true }) }),
      messageRow({ id: 'cccccccc-cccc-4ccc-8ccc-000000000001', kind: 'voice', body: null, voice: voice({ status: 'deleted', played_by_peer: false }) }),
    ];
    const response = await voiceApp(repository({ listMessages: vi.fn(async () => rows) })).inject({ method: 'GET', url, headers });
    const [fromPeer, mine] = response.json().messages;
    expect(fromPeer.voice).toMatchObject({ played: false, url: 'https://r2/v1.m4a' });
    expect(mine.voice).toMatchObject({ played: false, url: null });
  });

  it('maps unusable recordings to CHAT_VOICE_UNUSABLE', async () => {
    const repo = repository({ sendMessage: vi.fn(async () => { throw { code: 'GRAUD' }; }) });
    const response = await voiceApp(repo).inject({
      method: 'POST', url, headers, payload: { client_message_id: 'client-0001', kind: 'voice', upload_id: uploadId },
    });
    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe('CHAT_VOICE_UNUSABLE');
  });

  it('marks a recording as played; unknown messages answer 404', async () => {
    const repo = repository();
    const played = `${url}/${messageId}/played`;
    expect((await voiceApp(repo).inject({ method: 'POST', url: played, headers })).statusCode).toBe(204);
    expect(repo.markVoicePlayed).toHaveBeenCalledWith(me.id, conversationId, messageId);
    expect((await voiceApp(repo).inject({ method: 'POST', url: played })).statusCode).toBe(401);
    const missing = repository({ markVoicePlayed: vi.fn(async () => { throw { code: 'P0002' }; }) });
    expect((await voiceApp(missing).inject({ method: 'POST', url: played, headers })).statusCode).toBe(404);
  });
});

describe('B6: GIFs and stickers', () => {
  const url = `/v1/conversations/${conversationId}/messages`;
  const item = {
    id: 'abc123', type: 'gif' as const, title: 'Party', url: 'https://media.giphy.com/media/abc123/200w.gif', width: 200, height: 150,
    preview_url: 'https://media.giphy.com/media/abc123/200w_d.gif', large_url: 'https://media.giphy.com/media/abc123/giphy.gif',
  };
  const provider = (overrides: Record<string, unknown> = {}) => ({
    enabled: true,
    trending: vi.fn(async () => ({ gifs: [item], next_cursor: '24' })),
    search: vi.fn(async () => ({ gifs: [], next_cursor: null })),
    get: vi.fn(async () => item),
    ...overrides,
  });
  const gifApp = (repo: ConversationRepository, gifs: ReturnType<typeof provider> | null = provider()) => buildApp({
    authTokenVerifier: verify,
    communityEnabled: true,
    rateLimit: { disabled: true },
    conversationService: createConversationService(repo, signAvatars, null, null, null, gifs),
  });
  const gifRow = () => messageRow({
    kind: 'gif', body: 'GIF',
    gif: { gif_id: 'abc123', media_type: 'gif', title: 'Party', url: item.url, preview_url: item.preview_url, large_url: item.large_url, width: 200, height: 150 },
  });

  it('loads the GIF from GIPHY itself and sends it', async () => {
    const repo = repository({ getMessage: vi.fn(async () => gifRow()) });
    const gifs = provider();
    const response = await gifApp(repo, gifs).inject({ method: 'POST', url, headers, payload: { client_message_id: 'client-0001', kind: 'gif', gif_id: 'abc123' } });
    expect(response.statusCode).toBe(201);
    expect(gifs.get).toHaveBeenCalledWith('abc123');
    expect(repo.sendGif).toHaveBeenCalledWith(me.id, conversationId, 'client-0001', item);
    expect(repo.sendMessage).not.toHaveBeenCalled();
    expect(response.json().message).toMatchObject({
      kind: 'gif', body: 'GIF',
      gif: { id: 'abc123', type: 'gif', title: 'Party', url: item.url, preview_url: item.preview_url, large_url: item.large_url, width: 200, height: 150 },
    });
  });

  it.each([
    [{ client_message_id: 'client-0001', kind: 'gif' }],
    [{ client_message_id: 'client-0001', kind: 'gif', gif_id: '../../x' }],
    [{ client_message_id: 'client-0001', kind: 'gif', gif_id: 'abc', url: 'https://evil.test/x.gif' }],
  ])('rejects invalid GIF payloads %#', async (payload) => {
    const repo = repository();
    expect((await gifApp(repo).inject({ method: 'POST', url, headers, payload })).statusCode).toBe(400);
    expect(repo.sendGif).not.toHaveBeenCalled();
  });

  it('answers 503 without a key and passes GIPHY refusals on', async () => {
    const repo = repository();
    const off = await gifApp(repo, provider({ enabled: false })).inject({ method: 'POST', url, headers, payload: { client_message_id: 'client-0001', kind: 'gif', gif_id: 'abc' } });
    expect(off.statusCode).toBe(503);
    expect(off.json().error.code).toBe('GIF_UNAVAILABLE');
    const refused = provider({ get: vi.fn(async () => { throw new AppError(422, 'GIF_NOT_ALLOWED', 'no'); }) });
    const response = await gifApp(repo, refused).inject({ method: 'POST', url, headers, payload: { client_message_id: 'client-0001', kind: 'gif', gif_id: 'abc' } });
    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe('GIF_NOT_ALLOWED');
    expect(repo.sendGif).not.toHaveBeenCalled();
  });

  it('serves the picker: status, trending, search and validation', async () => {
    const gifs = provider();
    const app = gifApp(repository(), gifs);
    expect((await app.inject({ method: 'GET', url: '/v1/gifs/status', headers })).json()).toEqual({ gifs: { enabled: true } });
    const trending = await app.inject({ method: 'GET', url: '/v1/gifs?type=sticker&cursor=24', headers });
    expect(trending.json()).toEqual({ gifs: [item], next_cursor: '24' });
    expect(gifs.trending).toHaveBeenCalledWith('sticker', '24');
    await app.inject({ method: 'GET', url: '/v1/gifs?q=party', headers });
    expect(gifs.search).toHaveBeenCalledWith('gif', 'party', null);
    expect((await app.inject({ method: 'GET', url: '/v1/gifs?type=video', headers })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/v1/gifs' })).statusCode).toBe(401);
    const disabled = gifApp(repository(), provider({ enabled: false }));
    expect((await disabled.inject({ method: 'GET', url: '/v1/gifs/status', headers })).json()).toEqual({ gifs: { enabled: false } });
    expect((await disabled.inject({ method: 'GET', url: '/v1/gifs', headers })).statusCode).toBe(503);
  });

  it('rate limits the picker at 60 requests per minute', async () => {
    const app = buildApp({
      authTokenVerifier: verify, communityEnabled: true, rateLimit: { disabled: false },
      conversationService: createConversationService(repository(), signAvatars, null, null, null, provider()),
    });
    let last = 0;
    for (let i = 0; i < 61; i += 1) last = (await app.inject({ method: 'GET', url: '/v1/gifs', headers })).statusCode;
    expect(last).toBe(429);
  });
});
