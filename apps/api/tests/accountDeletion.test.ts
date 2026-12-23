import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import {
  createAccountDeletionService,
  createRevenueCatCustomerDeleter,
  purgeSupabaseStorageFolders,
  type AccountDeletionDependencies,
} from '../src/modules/account/accountDeletionService.js';

const user = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const verify: AuthTokenVerifier = async (token) => token === 'user' ? user : null;
const headers = { authorization: 'Bearer user' };
const payload = { confirmation: 'DELETE' };

function deps(overrides: Partial<AccountDeletionDependencies> = {}) {
  const calls: string[] = [];
  const value: AccountDeletionDependencies = {
    purgeMediaFiles: vi.fn(async () => { calls.push('media'); return 2; }),
    purgeStorageFolders: vi.fn(async () => { calls.push('storage'); return 1; }),
    deleteBillingCustomer: vi.fn(async () => { calls.push('billing'); }),
    deleteUnlinkedRows: vi.fn(async () => { calls.push('rows'); }),
    deleteAuthUser: vi.fn(async () => { calls.push('auth'); }),
    logger: { info: vi.fn(), warn: vi.fn() },
    ...overrides,
  };
  return { value, calls };
}

function app(value: AccountDeletionDependencies, enabled = true) {
  return buildApp({
    authTokenVerifier: verify,
    accountDeletionEnabled: enabled,
    accountDeletionService: createAccountDeletionService(value),
  });
}

describe('DELETE /v1/account', () => {
  it('does not exist while the flag is off', async () => {
    const { value } = deps();
    const server = app(value, false);
    const response = await server.inject({ method: 'DELETE', url: '/v1/account', headers, payload });
    expect(response.statusCode).toBe(404);
    expect(value.deleteAuthUser).not.toHaveBeenCalled();
    await server.close();
  });

  it('requires auth', async () => {
    const { value } = deps();
    const server = app(value);
    const response = await server.inject({ method: 'DELETE', url: '/v1/account', payload });
    expect(response.statusCode).toBe(401);
    expect(value.purgeMediaFiles).not.toHaveBeenCalled();
    await server.close();
  });

  it.each([undefined, {}, { confirmation: 'delete' }, { confirmation: 'DELETE', userId: user.id }])(
    'requires the exact confirmation (%j)',
    async (body) => {
      const { value } = deps();
      const server = app(value);
      const response = await server.inject({ method: 'DELETE', url: '/v1/account', headers, payload: body as object });
      expect(response.statusCode).toBe(400);
      expect(value.purgeMediaFiles).not.toHaveBeenCalled();
      expect(value.deleteAuthUser).not.toHaveBeenCalled();
      await server.close();
    },
  );

  it('deletes files first, then billing, rows and the auth user of the caller only', async () => {
    const { value, calls } = deps();
    const server = app(value);
    const response = await server.inject({ method: 'DELETE', url: '/v1/account', headers, payload });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ deleted: true });
    expect(calls).toEqual(['media', 'storage', 'billing', 'rows', 'auth']);
    expect(value.deleteAuthUser).toHaveBeenCalledWith(user.id);
    await server.close();
  });

  it('stops before touching data when files cannot be removed', async () => {
    const { value } = deps({ purgeStorageFolders: vi.fn(async () => { throw new Error('storage down'); }) });
    const server = app(value);
    const response = await server.inject({ method: 'DELETE', url: '/v1/account', headers, payload });
    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe('ACCOUNT_DELETION_FAILED');
    expect(value.deleteBillingCustomer).not.toHaveBeenCalled();
    expect(value.deleteUnlinkedRows).not.toHaveBeenCalled();
    expect(value.deleteAuthUser).not.toHaveBeenCalled();
    await server.close();
  });

  it('still deletes the account when RevenueCat fails or is not configured', async () => {
    for (const billing of [vi.fn(async () => { throw new Error('rc down'); }), null]) {
      const { value } = deps({ deleteBillingCustomer: billing });
      const service = createAccountDeletionService(value);
      await expect(service.deleteAccount(user, payload)).resolves.toEqual({ deleted: true });
      expect(value.deleteAuthUser).toHaveBeenCalledOnce();
    }
  });

  it('reports a database failure without leaking details', async () => {
    const { value } = deps({ deleteAuthUser: vi.fn(async () => { throw new Error('secret detail'); }) });
    const server = app(value);
    const response = await server.inject({ method: 'DELETE', url: '/v1/account', headers, payload });
    expect(response.statusCode).toBe(503);
    expect(response.body).not.toContain('secret detail');
    await server.close();
  });
});

describe('purgeSupabaseStorageFolders', () => {
  it('removes files in the user folder, walks sub folders and ignores missing buckets', async () => {
    const removed: Array<[string, string[]]> = [];
    const tree: Record<string, Array<{ name: string; id: string | null }>> = {
      [`profile-avatars:${user.id}`]: [{ name: 'a.jpg', id: '1' }, { name: 'old', id: null }],
      [`profile-avatars:${user.id}/old`]: [{ name: 'b.png', id: '2' }],
    };
    const storage = {
      from: (bucket: string) => ({
        list: async (folder: string) => bucket === 'feedback-images'
          ? { data: null, error: { message: 'Bucket not found' } }
          : { data: tree[`${bucket}:${folder}`] ?? [], error: null },
        remove: async (paths: string[]) => { removed.push([bucket, paths]); return { data: [], error: null }; },
      }),
    };
    const count = await purgeSupabaseStorageFolders({ storage } as never, user.id);
    expect(count).toBe(2);
    expect(removed).toEqual([['profile-avatars', [`${user.id}/a.jpg`, `${user.id}/old/b.png`]]]);
  });

  it('refuses anything but a user id', async () => {
    await expect(purgeSupabaseStorageFolders({ storage: {} } as never, '../')).rejects.toThrow();
  });
});

describe('createRevenueCatCustomerDeleter', () => {
  it('calls the delete endpoint and treats 404 as done', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 404 }));
    await createRevenueCatCustomerDeleter('sk_test', fetchImpl as never)(user.id);
    expect(fetchImpl).toHaveBeenCalledWith(
      `https://api.revenuecat.com/v1/subscribers/${user.id}`,
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('throws on other errors', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 500 }));
    await expect(createRevenueCatCustomerDeleter('sk_test', fetchImpl as never)(user.id)).rejects.toThrow();
  });
});
