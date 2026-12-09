import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { createMessageActionService } from '../src/modules/community/messageActionService.js';
import { isSingleEmoji } from '../src/modules/community/conversationSchemas.js';
import type { ConversationRepository } from '../src/modules/community/conversationRepository.js';
import type { CommunityNotifier } from '../src/modules/community/communityNotifier.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const peer = '22222222-2222-4222-8222-222222222222';
const conversationId = '33333333-3333-4333-8333-333333333333';
const messageId = '44444444-4444-4444-8444-444444444444';
const verify: AuthTokenVerifier = async (token) => token === 'me' ? me : null;
const headers = { authorization: 'Bearer me' };
const base = `/v1/conversations/${conversationId}/messages/${messageId}`;

type Repo = Pick<ConversationRepository, 'setReaction' | 'removeReaction' | 'listReactions' | 'hideMessage' | 'isActiveMember'>;

function repository(overrides: Partial<Repo> = {}): Repo {
  return {
    setReaction: vi.fn(async () => ({ changed: true, sender_id: peer })),
    removeReaction: vi.fn(async () => true),
    listReactions: vi.fn(async () => [
      { user_id: me.id, username: 'alpha', avatar_path: null, emoji: '🔥', created_at: '2026-12-09T10:00:00.000Z' },
      { user_id: peer, username: 'bravo', avatar_path: 'p/b.png', emoji: '❤️', created_at: '2026-12-09T09:00:00.000Z' },
    ]),
    hideMessage: vi.fn(async () => true),
    isActiveMember: vi.fn(async () => true),
    ...overrides,
  };
}

function notifier() {
  return { notifyReaction: vi.fn(async () => undefined) } as unknown as CommunityNotifier & { notifyReaction: ReturnType<typeof vi.fn> };
}

function app(repo: Repo, push = notifier()) {
  return buildApp({
    authTokenVerifier: verify,
    communityEnabled: true,
    rateLimit: { disabled: true },
    communityNotifier: push,
    messageActionService: createMessageActionService(repo, async (paths) => new Map(paths.filter(Boolean).map((path) => [path!, `https://signed/${path}`]))),
  } as Parameters<typeof buildApp>[0]);
}

describe('single emoji validation', () => {
  it('accepts any single emoji, including sequences, skin tones, flags and keycaps', () => {
    for (const emoji of ['❤️', '🔥', '👍🏽', '👨‍👩‍👧', '🏳️‍🌈', '🇩🇪', '1️⃣', '🫶']) expect(isSingleEmoji(emoji)).toBe(true);
  });

  it('rejects text, several emojis and whitespace', () => {
    for (const value of ['', 'a', 'ok', '❤️❤️', '🔥 ', ' ', '❤️a', 'x'.repeat(40), '<script>']) expect(isSingleEmoji(value)).toBe(false);
  });
});

describe('B2a message actions', () => {
  it('requires auth', async () => {
    const server = app(repository());
    expect((await server.inject({ method: 'PUT', url: `${base}/reaction`, payload: { emoji: '🔥' } })).statusCode).toBe(401);
    await server.close();
  });

  it('sets a reaction and pushes the author once', async () => {
    const repo = repository();
    const push = notifier();
    const server = app(repo, push);
    const response = await server.inject({ method: 'PUT', url: `${base}/reaction`, headers, payload: { emoji: '🔥' } });
    expect(response.statusCode).toBe(204);
    expect(repo.setReaction).toHaveBeenCalledWith(me.id, conversationId, messageId, '🔥');
    expect(push.notifyReaction).toHaveBeenCalledWith(messageId, me.id, '🔥');
    await server.close();
  });

  it('does not push unchanged reactions or reactions to own messages', async () => {
    for (const result of [{ changed: false, sender_id: peer }, { changed: true, sender_id: me.id }]) {
      const push = notifier();
      const server = app(repository({ setReaction: vi.fn(async () => result) }), push);
      await server.inject({ method: 'PUT', url: `${base}/reaction`, headers, payload: { emoji: '❤️' } });
      expect(push.notifyReaction).not.toHaveBeenCalled();
      await server.close();
    }
  });

  it('rejects invalid emojis before touching the database', async () => {
    const repo = repository();
    const server = app(repo);
    for (const payload of [{ emoji: 'hallo' }, { emoji: '🔥🔥' }, {}, { emoji: '🔥', extra: 1 }]) {
      expect((await server.inject({ method: 'PUT', url: `${base}/reaction`, headers, payload })).statusCode).toBe(400);
    }
    expect(repo.setReaction).not.toHaveBeenCalled();
    await server.close();
  });

  it('maps database refusals', async () => {
    const cases: Array<[string, number, string]> = [['P0002', 404, 'MESSAGE_NOT_FOUND'], ['GRBLK', 403, 'USER_BLOCKED'], ['GRNFR', 403, 'NOT_FRIENDS'], ['GRSUS', 403, 'COMMUNITY_SUSPENDED'], ['22023', 400, 'BAD_REQUEST']];
    for (const [code, status, appCode] of cases) {
      const server = app(repository({ setReaction: vi.fn(async () => { throw Object.assign(new Error('db'), { code }); }) }));
      const response = await server.inject({ method: 'PUT', url: `${base}/reaction`, headers, payload: { emoji: '🔥' } });
      expect(response.statusCode).toBe(status);
      expect(response.json().error.code).toBe(appCode);
      await server.close();
    }
  });

  it('removes a reaction for members only', async () => {
    const repo = repository();
    const server = app(repo);
    expect((await server.inject({ method: 'DELETE', url: `${base}/reaction`, headers })).statusCode).toBe(204);
    expect(repo.removeReaction).toHaveBeenCalledWith(me.id, conversationId, messageId);
    await server.close();

    const outsider = app(repository({ isActiveMember: vi.fn(async () => false) }));
    expect((await outsider.inject({ method: 'DELETE', url: `${base}/reaction`, headers })).statusCode).toBe(404);
    await outsider.close();
  });

  it('lists who reacted with signed avatars', async () => {
    const server = app(repository());
    const response = await server.inject({ method: 'GET', url: `${base}/reactions`, headers });
    expect(response.statusCode).toBe(200);
    expect(response.json().reactions).toEqual([
      { emoji: '🔥', user: { id: me.id, username: 'alpha', avatar_url: null }, mine: true },
      { emoji: '❤️', user: { id: peer, username: 'bravo', avatar_url: 'https://signed/p/b.png' }, mine: false },
    ]);
    await server.close();
  });

  it('hides a message for me and answers 404 when it is not mine to see', async () => {
    const repo = repository();
    const server = app(repo);
    expect((await server.inject({ method: 'POST', url: `${base}/hide`, headers })).statusCode).toBe(204);
    expect(repo.hideMessage).toHaveBeenCalledWith(me.id, conversationId, messageId);
    await server.close();

    const missing = app(repository({ hideMessage: vi.fn(async () => false) }));
    expect((await missing.inject({ method: 'POST', url: `${base}/hide`, headers })).statusCode).toBe(404);
    await missing.close();
  });
});
