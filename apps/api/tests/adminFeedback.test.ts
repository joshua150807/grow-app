import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { createAdminFeedbackService } from '../src/modules/adminFeedback/adminFeedbackService.js';
import {
  createAdminFeedbackRepository,
  type AdminFeedbackRepository,
} from '../src/modules/adminFeedback/adminFeedbackRepository.js';

const feedbackId = '44444444-4444-4444-8444-444444444444';
const users = {
  'user-token': { id: 'user-1', email: null, role: 'authenticated' },
  'admin-token': { id: 'admin-1', email: null, role: 'authenticated' },
  'ceo-claim-token': { id: 'ceo-1', email: null, role: 'ceo' },
} as const;

const authTokenVerifier: AuthTokenVerifier = async (token) => users[token as keyof typeof users] ?? null;

function repository(overrides: Partial<AdminFeedbackRepository> = {}): AdminFeedbackRepository {
  return {
    getProfileRole: vi.fn(async (userId: string) => (userId === 'admin-1' ? 'admin' : 'user')),
    listFeedback: vi.fn(async () => [
      { username: 'josh', feedback: { id: feedbackId, message: 'Bug', admin_category: 'technical', archived_at: null } },
    ]),
    countFeedback: vi.fn(async () => ({ technical: 3, design: 1, archived: 2 })),
    updateFeedback: vi.fn(async (id: string, changes: { category?: 'technical' | 'design'; archived?: boolean }) => ({
      id,
      admin_category: changes.category ?? 'technical',
      archived_at: changes.archived ? '2026-12-11T08:00:00+00' : null,
    })),
    ...overrides,
  };
}

function app(value: AdminFeedbackRepository) {
  return buildApp({ authTokenVerifier, adminFeedbackService: createAdminFeedbackService(value) });
}

const admin = { authorization: 'Bearer admin-token' };

describe('admin feedback API', () => {
  it('requires authentication', async () => {
    const value = repository();
    const server = app(value);
    const response = await server.inject({ method: 'GET', url: '/v1/admin/feedback' });
    expect(response.statusCode).toBe(401);
    expect(value.listFeedback).not.toHaveBeenCalled();
    await server.close();
  });

  it('rejects users without the admin or ceo role, for reading and writing', async () => {
    const value = repository();
    const server = app(value);
    const list = await server.inject({ method: 'GET', url: '/v1/admin/feedback', headers: { authorization: 'Bearer user-token' } });
    expect(list.statusCode).toBe(403);
    const patch = await server.inject({
      method: 'PATCH', url: `/v1/admin/feedback/${feedbackId}`, headers: { authorization: 'Bearer user-token' },
      payload: { archived: true },
    });
    expect(patch.statusCode).toBe(403);
    expect(value.listFeedback).not.toHaveBeenCalled();
    expect(value.updateFeedback).not.toHaveBeenCalled();
    await server.close();
  });

  it('lists the technical tab by default with counts for every tab', async () => {
    const value = repository();
    const server = app(value);
    const response = await server.inject({ method: 'GET', url: '/v1/admin/feedback', headers: admin });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      view: 'technical',
      items: [{ username: 'josh', feedback: { id: feedbackId, message: 'Bug', admin_category: 'technical', archived_at: null } }],
      counts: { technical: 3, design: 1, archived: 2 },
    });
    expect(value.listFeedback).toHaveBeenCalledWith('technical', 100);
    await server.close();
  });

  it('lists the design and archived tabs and accepts a role claim on the token', async () => {
    const value = repository();
    const server = app(value);
    const design = await server.inject({ method: 'GET', url: '/v1/admin/feedback?view=design&limit=20', headers: admin });
    expect(design.statusCode).toBe(200);
    expect(value.listFeedback).toHaveBeenCalledWith('design', 20);
    const archived = await server.inject({
      method: 'GET', url: '/v1/admin/feedback?view=archived', headers: { authorization: 'Bearer ceo-claim-token' },
    });
    expect(archived.statusCode).toBe(200);
    expect(value.listFeedback).toHaveBeenCalledWith('archived', 100);
    await server.close();
  });

  it('rejects an unknown view or limit', async () => {
    const value = repository();
    const server = app(value);
    for (const query of ['view=praise', 'limit=0', 'limit=500', 'other=1']) {
      const response = await server.inject({ method: 'GET', url: `/v1/admin/feedback?${query}`, headers: admin });
      expect(response.statusCode).toBe(400);
    }
    expect(value.listFeedback).not.toHaveBeenCalled();
    await server.close();
  });

  it('moves feedback to design and archives it', async () => {
    const value = repository();
    const server = app(value);
    const moved = await server.inject({
      method: 'PATCH', url: `/v1/admin/feedback/${feedbackId}`, headers: admin, payload: { category: 'design' },
    });
    expect(moved.statusCode).toBe(200);
    expect(moved.json()).toEqual({ feedback: { id: feedbackId, admin_category: 'design', archived_at: null } });
    expect(value.updateFeedback).toHaveBeenCalledWith(feedbackId, { category: 'design' });

    const archived = await server.inject({
      method: 'PATCH', url: `/v1/admin/feedback/${feedbackId}`, headers: admin, payload: { archived: true },
    });
    expect(archived.statusCode).toBe(200);
    expect(archived.json().feedback.archived_at).toBe('2026-12-11T08:00:00+00');
    await server.close();
  });

  it('rejects empty or invalid updates and unknown ids', async () => {
    const value = repository({ updateFeedback: vi.fn(async () => null) });
    const server = app(value);
    for (const payload of [{}, { category: 'praise' }, { archived: 'yes' }, { archived: true, extra: 1 }]) {
      const response = await server.inject({ method: 'PATCH', url: `/v1/admin/feedback/${feedbackId}`, headers: admin, payload });
      expect(response.statusCode).toBe(400);
    }
    const badId = await server.inject({ method: 'PATCH', url: '/v1/admin/feedback/nope', headers: admin, payload: { archived: true } });
    expect(badId.statusCode).toBe(400);
    const missing = await server.inject({
      method: 'PATCH', url: `/v1/admin/feedback/${feedbackId}`, headers: admin, payload: { archived: false },
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe('FEEDBACK_NOT_FOUND');
    await server.close();
  });
});

describe('admin feedback repository', () => {
  it('filters by tab: open feedback of a category, or every archived feedback', async () => {
    const query = vi.fn(async () => ({ rows: [] }));
    await createAdminFeedbackRepository({ query } as never).listFeedback('design', 50);
    const [sql, parameters] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toContain('to_jsonb(f) as feedback');
    expect(sql).toContain("when $1 = 'archived' then f.archived_at is not null");
    expect(sql).toContain('else f.archived_at is null and f.admin_category = $1');
    expect(sql).toContain('order by f.created_at desc');
    expect(parameters).toEqual(['design', 50]);
  });

  it('keeps the first archive time and clears it when restoring', async () => {
    const query = vi.fn(async () => ({ rows: [] }));
    const value = createAdminFeedbackRepository({ query } as never);
    expect(await value.updateFeedback(feedbackId, { archived: true })).toBeNull();
    const [sql, parameters] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toContain('admin_category = coalesce($2, admin_category)');
    expect(sql).toContain('when $3::boolean then coalesce(archived_at, now())');
    expect(sql).toContain('where id = $1');
    expect(parameters).toEqual([feedbackId, null, true]);
  });
});

describe('feedback admin triage migration', () => {
  it('adds defaulted columns and stops app users from setting them', async () => {
    const sql = (await readFile(
      new URL('../../../supabase/migrations/20261218120000_feedback_admin_triage.sql', import.meta.url),
      'utf8',
    )).toLowerCase();
    expect(sql).toContain("add column if not exists admin_category text not null default 'technical'");
    expect(sql).toContain('add column if not exists archived_at timestamptz null');
    expect(sql).toContain("check (admin_category in ('technical', 'design'))");
    expect(sql).toContain("current_user in ('anon', 'authenticated')");
    expect(sql).toContain('before insert or update on public.feedback');
    expect(sql).toContain("set search_path = ''");
    expect(sql).not.toMatch(/\b(drop table|delete from|grant)\b/);
  });
});
