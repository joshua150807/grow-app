import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { MediaStorage } from '../src/modules/media/r2Storage.js';
import { createActivityService, type ActivityRepository, type ActivityRow } from '../src/modules/social/activityService.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const actor = '22222222-2222-4222-8222-222222222222';
const verify: AuthTokenVerifier = async (token) => (token === 'me' ? me : null);
const headers = { authorization: 'Bearer me' };

function row(overrides: Partial<ActivityRow> = {}): ActivityRow {
  return {
    type: 'like', created_at: '2026-12-11 10:00:00.5+00', actor_id: actor, actor_username: 'fan', actor_avatar_path: null,
    post_id: '33333333-3333-4333-8333-333333333333', comment_id: null, comment_body: null, thumb_key: 'social/t.jpg', ...overrides,
  };
}

function app(rows: ActivityRow[], socialEnabled = true) {
  const repository: ActivityRepository = { list: vi.fn(async () => rows) };
  const storage = { createReadUrl: vi.fn(async (key: string) => `https://r2/${key}`) } as unknown as MediaStorage;
  return {
    repository,
    server: buildApp({
      authTokenVerifier: verify, socialEnabled, rateLimit: { disabled: true },
      activityService: createActivityService({ repository, storage, signAvatars: async () => new Map() }),
    }),
  };
}

describe('GET /v1/social/activity', () => {
  it('is behind SOCIAL_ENABLED and needs a session', async () => {
    expect((await app([], false).server.inject({ method: 'GET', url: '/v1/social/activity', headers })).statusCode).toBe(404);
    expect((await app([]).server.inject({ method: 'GET', url: '/v1/social/activity' })).statusCode).toBe(401);
  });

  it('returns items with signed thumbnails and a cursor', async () => {
    const rows = Array.from({ length: 31 }, () => row());
    const { server, repository } = app(rows);
    const response = await server.inject({ method: 'GET', url: '/v1/social/activity', headers });
    expect(response.statusCode).toBe(200);
    expect(response.json().items).toHaveLength(30);
    expect(response.json().items[0]).toEqual({
      type: 'like', created_at: '2026-12-11 10:00:00.5+00', actor: { id: actor, username: 'fan', avatar_url: null },
      post_id: '33333333-3333-4333-8333-333333333333', story_id: null, comment_id: null, comment: null, thumb_url: 'https://r2/social/t.jpg',
    });
    expect(response.json().next_cursor).toEqual(expect.any(String));
    expect(repository.list).toHaveBeenCalledWith(me.id, null, 31);

    const next = await server.inject({ method: 'GET', url: `/v1/social/activity?cursor=${response.json().next_cursor}`, headers });
    expect(next.statusCode).toBe(200);
    expect(repository.list).toHaveBeenLastCalledWith(me.id, { t: '2026-12-11 10:00:00.5+00', id: actor }, 31);
    expect((await server.inject({ method: 'GET', url: '/v1/social/activity?cursor=bad!', headers })).statusCode).toBe(400);
  });
});
