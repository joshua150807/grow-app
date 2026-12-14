import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { ConversationService } from '../src/modules/community/conversationService.js';
import {
  createGroupProfileService,
  isGroupAvatarPath,
  type GroupAccess,
  type GroupAvatarStorage,
  type GroupProfileRepository,
} from '../src/modules/community/groupProfileService.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const conversationId = '33333333-3333-4333-8333-333333333333';
const otherId = '66666666-6666-4666-8666-666666666666';
const file = '0d6c1f6e-2b0a-4c9e-8f6e-3f7c1a2b4c5d.jpg';
const avatarPath = `groups/${conversationId}/${file}`;
const verify: AuthTokenVerifier = async (token) => token === 'me' ? me : null;
const headers = { authorization: 'Bearer me' };

function repository(access: GroupAccess = { type: 'group', role: 'owner' }, previous: string | null = null): GroupProfileRepository {
  return {
    getAccess: vi.fn(async () => access),
    setDescription: vi.fn(async () => undefined),
    setAvatarPath: vi.fn(async () => previous),
  };
}

function storage(): GroupAvatarStorage {
  return {
    createSignedUpload: vi.fn(async () => ({ path: avatarPath, token: 'token' })),
    verify: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
  };
}

function conversations(): ConversationService {
  const conversation = { id: conversationId, type: 'group', title: 'Run club' };
  return {
    renameGroup: vi.fn(async () => conversation),
    getConversation: vi.fn(async () => conversation),
  } as unknown as ConversationService;
}

function app(repo: GroupProfileRepository, store = storage(), service = conversations()) {
  return {
    service,
    store,
    server: buildApp({
      authTokenVerifier: verify,
      communityEnabled: true,
      rateLimit: { disabled: true },
      conversationService: service,
      groupProfileService: createGroupProfileService(repo, store, () => undefined),
    }),
  };
}

describe('group picture and description', () => {
  it('keeps the old rename body working', async () => {
    const repo = repository();
    const { server, service } = app(repo);
    const response = await server.inject({ method: 'PATCH', url: `/v1/conversations/${conversationId}`, headers, payload: { title: 'Morning' } });
    expect(response.statusCode).toBe(200);
    expect(service.renameGroup).toHaveBeenCalledWith(me, { id: conversationId }, { title: 'Morning' });
    expect(repo.setDescription).not.toHaveBeenCalled();
    await server.close();
  });

  it('lets the owner set and clear the description', async () => {
    const repo = repository();
    const { server, service } = app(repo);
    const set = await server.inject({ method: 'PATCH', url: `/v1/conversations/${conversationId}`, headers, payload: { description: '  Laufen am Sonntag  ' } });
    expect(set.statusCode).toBe(200);
    expect(repo.setDescription).toHaveBeenCalledWith(me.id, conversationId, 'Laufen am Sonntag');
    expect(service.renameGroup).not.toHaveBeenCalled();
    await server.inject({ method: 'PATCH', url: `/v1/conversations/${conversationId}`, headers, payload: { description: '' } });
    expect(repo.setDescription).toHaveBeenLastCalledWith(me.id, conversationId, null);
    await server.close();
  });

  it('rejects empty, unknown and too long updates', async () => {
    const { server } = app(repository());
    for (const payload of [{}, { description: 'x'.repeat(301) }, { color: 'red' }]) {
      const response = await server.inject({ method: 'PATCH', url: `/v1/conversations/${conversationId}`, headers, payload });
      expect(response.statusCode).toBe(400);
    }
    await server.close();
  });

  it('only the group owner may change description or picture', async () => {
    const member = repository({ type: 'group', role: 'member' });
    const { server, store } = app(member);
    const description = await server.inject({ method: 'PATCH', url: `/v1/conversations/${conversationId}`, headers, payload: { description: 'Hi' } });
    expect(description.statusCode).toBe(403);
    const upload = await server.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/avatar/upload`, headers, payload: { mime_type: 'image/jpeg' } });
    expect(upload.statusCode).toBe(403);
    expect(member.setDescription).not.toHaveBeenCalled();
    expect(store.createSignedUpload).not.toHaveBeenCalled();
    await server.close();

    for (const access of [null, { type: 'direct', role: 'member' } as const]) {
      const { server: other } = app(repository(access));
      const response = await other.inject({ method: 'DELETE', url: `/v1/conversations/${conversationId}/avatar`, headers });
      expect(response.statusCode).toBe(404);
      await other.close();
    }
  });

  it('signs an upload inside the group folder and confirms it, deleting the previous picture', async () => {
    const previous = `groups/${conversationId}/1a2b3c4d-1111-4222-8333-444455556666.png`;
    const repo = repository({ type: 'group', role: 'owner' }, previous);
    const { server, store } = app(repo);
    const upload = await server.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/avatar/upload`, headers, payload: { mime_type: 'image/jpeg' } });
    expect(upload.statusCode).toBe(200);
    expect(upload.json().upload).toMatchObject({ path: avatarPath, token: 'token', mime_type: 'image/jpeg' });
    expect(store.createSignedUpload).toHaveBeenCalledWith(conversationId, 'image/jpeg');

    const confirm = await server.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/avatar/confirm`, headers, payload: { path: avatarPath } });
    expect(confirm.statusCode).toBe(200);
    expect(store.verify).toHaveBeenCalledWith(avatarPath);
    expect(repo.setAvatarPath).toHaveBeenCalledWith(me.id, conversationId, avatarPath);
    expect(store.remove).toHaveBeenCalledWith(previous);
    await server.close();
  });

  it('refuses paths outside the group folder', async () => {
    const repo = repository();
    const { server, store } = app(repo);
    for (const path of [`groups/${otherId}/${file}`, `${me.id}/${file}`, `groups/${conversationId}/../${file}`]) {
      const response = await server.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/avatar/confirm`, headers, payload: { path } });
      expect(response.statusCode).toBe(400);
    }
    expect(store.verify).not.toHaveBeenCalled();
    expect(repo.setAvatarPath).not.toHaveBeenCalled();
    await server.close();
  });

  it('validates group avatar paths strictly', () => {
    expect(isGroupAvatarPath(conversationId, avatarPath)).toBe(true);
    expect(isGroupAvatarPath(conversationId, `groups/${conversationId}/${file}.exe`)).toBe(false);
    expect(isGroupAvatarPath(conversationId, `groups/${conversationId}/nested/${file}`)).toBe(false);
  });
});

describe('group profile in conversation responses', () => {
  it('sends the signed group picture and description for groups only', async () => {
    const { createConversationService } = await import('../src/modules/community/conversationService.js');
    const base = {
      id: conversationId, title: 'Run club', created_at: '2026-12-01', sort_at: '2026-12-01', my_role: 'owner' as const,
      muted_until: null, member_count: 3, unread_count: 0, can_send: true, peer_id: null, peer_username: null,
      peer_avatar_path: null, last_message: null,
    };
    const repo = {
      listConversations: vi.fn(async () => [
        { ...base, type: 'group' as const, group_avatar_path: avatarPath, group_description: 'Sonntags laufen' },
        { ...base, id: otherId, type: 'direct' as const, group_avatar_path: null, group_description: null },
      ]),
    };
    const sign = vi.fn(async (paths: Array<string | null | undefined>) => new Map(
      paths.filter((path): path is string => Boolean(path)).map((path) => [path, `https://signed/${path}`]),
    ));
    const service = createConversationService(repo as never, sign);
    const { conversations: list } = await service.listConversations(me, {});
    expect(list[0]).toMatchObject({ group_avatar_url: `https://signed/${avatarPath}`, description: 'Sonntags laufen' });
    expect(list[1]).not.toHaveProperty('group_avatar_url');
    expect(list[1]).not.toHaveProperty('description');
  });
});
