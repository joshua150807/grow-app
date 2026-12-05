import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { createAdminVideoRatingService } from '../src/modules/adminVideoRatings/adminVideoRatingService.js';
import {
  createAdminVideoRatingRepository,
  type AdminVideoRatingRepository,
} from '../src/modules/adminVideoRatings/adminVideoRatingRepository.js';

const videoId = '33333333-3333-4333-8333-333333333333';
const users = {
  'user-token': { id: 'user-1', email: null, role: 'authenticated' },
  'admin-token': { id: 'admin-1', email: null, role: 'authenticated' },
  'ceo-claim-token': { id: 'ceo-1', email: null, role: 'ceo' },
} as const;

const authTokenVerifier: AuthTokenVerifier = async (token) => users[token as keyof typeof users] ?? null;

function repository(overrides: Partial<AdminVideoRatingRepository> = {}): AdminVideoRatingRepository {
  return {
    getProfileRole: vi.fn(async (userId: string) => (userId === 'admin-1' ? 'admin' : 'user')),
    listRatingsForVideo: vi.fn(async () => [
      { user_id: 'u1', username: 'josh', rating: 'fire', rated_at: '2026-11-30T09:00:00+00:00' },
      { user_id: 'u2', username: null, rating: 'thumbs_down', rated_at: null },
    ]),
    ...overrides,
  };
}

function app(value: AdminVideoRatingRepository) {
  return buildApp({ authTokenVerifier, adminVideoRatingService: createAdminVideoRatingService(value) });
}

const url = `/v1/admin/videos/${videoId}/ratings`;

describe('admin video ratings API', () => {
  it('requires authentication', async () => {
    const value = repository();
    const server = app(value);
    const response = await server.inject({ method: 'GET', url });
    expect(response.statusCode).toBe(401);
    expect(value.listRatingsForVideo).not.toHaveBeenCalled();
    await server.close();
  });

  it('rejects users without the admin or ceo profile role', async () => {
    const value = repository();
    const server = app(value);
    const response = await server.inject({ method: 'GET', url, headers: { authorization: 'Bearer user-token' } });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('FORBIDDEN');
    expect(value.getProfileRole).toHaveBeenCalledWith('user-1');
    expect(value.listRatingsForVideo).not.toHaveBeenCalled();
    await server.close();
  });

  it('lists who rated how for an admin (profile role)', async () => {
    const value = repository();
    const server = app(value);
    const response = await server.inject({ method: 'GET', url, headers: { authorization: 'Bearer admin-token' } });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      videoId,
      ratings: [
        { userId: 'u1', username: 'josh', rating: 'fire', ratedAt: '2026-11-30T09:00:00+00:00' },
        { userId: 'u2', username: null, rating: 'thumbs_down', ratedAt: null },
      ],
    });
    expect(value.listRatingsForVideo).toHaveBeenCalledWith(videoId);
    await server.close();
  });

  it('accepts an admin/ceo role claim on the token without a profile lookup', async () => {
    const value = repository();
    const server = app(value);
    const response = await server.inject({ method: 'GET', url, headers: { authorization: 'Bearer ceo-claim-token' } });
    expect(response.statusCode).toBe(200);
    expect(value.getProfileRole).not.toHaveBeenCalled();
    await server.close();
  });

  it('rejects an invalid video id before any lookup', async () => {
    const value = repository();
    const server = app(value);
    const response = await server.inject({
      method: 'GET', url: '/v1/admin/videos/not-a-uuid/ratings', headers: { authorization: 'Bearer admin-token' },
    });
    expect(response.statusCode).toBe(400);
    expect(value.getProfileRole).not.toHaveBeenCalled();
    expect(value.listRatingsForVideo).not.toHaveBeenCalled();
    await server.close();
  });
});

describe('admin video ratings repository', () => {
  it('reads ratings of one video joined with usernames, bounded and newest first', async () => {
    const query = vi.fn(async () => ({ rows: [] }));
    const value = createAdminVideoRatingRepository({ query } as never);
    await value.listRatingsForVideo(videoId);
    const [sql, parameters] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toContain('from public.video_ratings r');
    expect(sql).toContain('left join public.profiles p on p.id = r.user_id');
    expect(sql).toContain('where r.video_id = $1');
    expect(sql).toContain('order by rated_at desc nulls last');
    expect(sql).toMatch(/limit \d+/);
    expect(parameters).toEqual([videoId]);
  });

  it('reads the caller profile role by id', async () => {
    const query = vi.fn(async () => ({ rows: [{ role: 'ceo' }] }));
    const value = createAdminVideoRatingRepository({ query } as never);
    expect(await value.getProfileRole('admin-1')).toBe('ceo');
    expect(query.mock.calls[0]).toEqual(['select role from public.profiles where id = $1', ['admin-1']]);
  });
});
