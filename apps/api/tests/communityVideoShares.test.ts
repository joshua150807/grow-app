import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { ConversationRepository } from '../src/modules/community/conversationRepository.js';
import { createVideoShareService, type VideoRepository } from '../src/modules/community/videoShareService.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const friendA = '22222222-2222-4222-8222-222222222222';
const friendB = '33333333-3333-4333-8333-333333333333';
const groupId = '44444444-4444-4444-8444-444444444444';
const videoId = '55555555-5555-4555-8555-555555555555';
const verify: AuthTokenVerifier = async (token) => token === 'me' ? me : null;
const headers = { authorization: 'Bearer me' };
const video = { id: videoId, title: 'Clip', video_url: 'https://r2/clip.mp4', thumbnail_url: 'https://r2/clip.jpg' };

function conversations(overrides: Partial<ConversationRepository> = {}) {
  return {
    getOrCreateDirect: vi.fn(async (_user: string, other: string) => `direct-${other}`),
    sendMessage: vi.fn(async (_user: string, conversationId: string) => ({ message_id: `msg-${conversationId}`, inserted: true })),
    ...overrides,
  } as unknown as ConversationRepository & { getOrCreateDirect: ReturnType<typeof vi.fn>; sendMessage: ReturnType<typeof vi.fn> };
}

function videos(row: typeof video | null = video): VideoRepository {
  return { findActiveVideo: vi.fn(async () => row) };
}

function app(conversationRepo = conversations(), videoRepo = videos(), options: { rateLimitDisabled?: boolean; communityEnabled?: boolean } = {}) {
  return buildApp({
    authTokenVerifier: verify,
    communityEnabled: options.communityEnabled ?? true,
    rateLimit: { disabled: options.rateLimitDisabled ?? true },
    videoShareService: createVideoShareService(conversationRepo, videoRepo, () => undefined),
  });
}

const share = (payload: Record<string, unknown>) => ({ method: 'POST' as const, url: '/v1/video-shares', headers, payload });

describe('community video sharing API', () => {
  it('requires auth and the kill switch', async () => {
    const server = app();
    expect((await server.inject({ method: 'POST', url: '/v1/video-shares' })).statusCode).toBe(401);
    expect((await server.inject({ method: 'GET', url: `/v1/videos/${videoId}` })).statusCode).toBe(401);
    await server.close();
    const off = app(conversations(), videos(), { communityEnabled: false });
    expect((await off.inject({ method: 'GET', url: `/v1/videos/${videoId}`, headers })).statusCode).toBe(404);
    await off.close();
  });

  it('returns an active video and 404 for inactive or unknown ones', async () => {
    const server = app();
    const response = await server.inject({ method: 'GET', url: `/v1/videos/${videoId}`, headers });
    expect(response.json()).toEqual({ video });
    await server.close();

    const missing = app(conversations(), videos(null));
    const notFound = await missing.inject({ method: 'GET', url: `/v1/videos/${videoId}`, headers });
    expect(notFound.statusCode).toBe(404);
    expect(notFound.json().error.code).toBe('VIDEO_NOT_FOUND');
    expect((await missing.inject({ method: 'GET', url: '/v1/videos/abc', headers })).statusCode).toBe(400);
    await missing.close();
  });

  it('shares to friends and groups with stable per-target idempotency keys', async () => {
    const repo = conversations();
    const server = app(repo);
    const response = await server.inject(share({
      video_id: videoId,
      client_share_id: 'share-0001',
      body: '  Schau mal  ',
      targets: [{ user_id: friendA }, { conversation_id: groupId }, { user_id: friendA }],
    }));
    expect(response.statusCode).toBe(200);
    expect(response.json().sent_count).toBe(2);
    expect(response.json().results).toEqual([
      { target: { user_id: friendA }, status: 'sent', conversation_id: `direct-${friendA}`, message_id: `msg-direct-${friendA}`, error_code: null },
      { target: { conversation_id: groupId }, status: 'sent', conversation_id: groupId, message_id: `msg-${groupId}`, error_code: null },
    ]);
    expect(repo.sendMessage).toHaveBeenNthCalledWith(1, me.id, `direct-${friendA}`, {
      client_message_id: 'share-0001:0', kind: 'video_share', video_id: videoId, body: 'Schau mal',
    });
    expect(repo.sendMessage).toHaveBeenNthCalledWith(2, me.id, groupId, expect.objectContaining({ client_message_id: 'share-0001:1' }));
    expect(repo.getOrCreateDirect).toHaveBeenCalledTimes(1);
    await server.close();
  });

  it('reports partial failures per target', async () => {
    const repo = conversations({
      getOrCreateDirect: vi.fn(async (_user: string, other: string) => {
        if (other === friendB) throw { code: 'GRNFR' };
        return `direct-${other}`;
      }),
    } as Partial<ConversationRepository>);
    const server = app(repo);
    const response = await server.inject(share({
      video_id: videoId,
      client_share_id: 'share-0002',
      targets: [{ user_id: friendB }, { user_id: friendA }],
    }));
    expect(response.json().results.map((result: { status: string; error_code: string | null }) => [result.status, result.error_code])).toEqual([
      ['failed', 'NOT_FRIENDS'],
      ['sent', null],
    ]);
    await server.close();
  });

  it('stops after account-level failures', async () => {
    const repo = conversations({ sendMessage: vi.fn(async () => { throw { code: 'GRSUS' }; }) } as Partial<ConversationRepository>);
    const server = app(repo);
    const response = await server.inject(share({
      video_id: videoId,
      client_share_id: 'share-0003',
      targets: [{ conversation_id: groupId }, { user_id: friendA }],
    }));
    expect(response.json().results).toHaveLength(1);
    expect(response.json().results[0].error_code).toBe('COMMUNITY_SUSPENDED');
    await server.close();
  });

  it('records unexpected errors as INTERNAL_ERROR without leaking details', async () => {
    const repo = conversations({ sendMessage: vi.fn(async () => { throw { code: 'XX000', message: 'secret sql' }; }) } as Partial<ConversationRepository>);
    const server = app(repo);
    const response = await server.inject(share({ video_id: videoId, client_share_id: 'share-0004', targets: [{ conversation_id: groupId }] }));
    expect(response.json().results[0].error_code).toBe('INTERNAL_ERROR');
    expect(response.body).not.toContain('secret sql');
    await server.close();
  });

  it('refuses inactive videos before sending anything', async () => {
    const repo = conversations();
    const server = app(repo, videos(null));
    const response = await server.inject(share({ video_id: videoId, client_share_id: 'share-0005', targets: [{ conversation_id: groupId }] }));
    expect(response.statusCode).toBe(404);
    expect(repo.sendMessage).not.toHaveBeenCalled();
    await server.close();
  });

  it.each([
    [{ video_id: videoId, client_share_id: 'share-0006', targets: [] }],
    [{ video_id: videoId, client_share_id: 'share-0006', targets: Array.from({ length: 11 }, () => ({ conversation_id: groupId })) }],
    [{ video_id: videoId, client_share_id: 'bad id!', targets: [{ conversation_id: groupId }] }],
    [{ video_id: videoId, client_share_id: 'share-0006', targets: [{ conversation_id: groupId, user_id: friendA }] }],
    [{ video_id: videoId, client_share_id: 'share-0006', targets: [{ conversation_id: groupId }], body: 'x'.repeat(2001) }],
  ])('rejects invalid share payloads %#', async (payload) => {
    const repo = conversations();
    const server = app(repo);
    expect((await server.inject(share(payload))).statusCode).toBe(400);
    expect(repo.sendMessage).not.toHaveBeenCalled();
    await server.close();
  });

  it('rate limits sharing at 10 per minute', async () => {
    const server = app(conversations(), videos(), { rateLimitDisabled: false });
    const payload = { video_id: videoId, client_share_id: 'share-0007', targets: [{ conversation_id: groupId }] };
    for (let index = 0; index < 10; index += 1) expect((await server.inject(share(payload))).statusCode).toBe(200);
    expect((await server.inject(share(payload))).statusCode).toBe(429);
    await server.close();
  });
});
