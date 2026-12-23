import type { Pool } from 'pg';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { config } from '../../config/index.js';
import { getPgPool } from '../../db/client.js';
import { AppError } from '../../errors/appError.js';
import { getSupabaseAdminClient } from '../../integrations/supabase/adminClient.js';
import { purgeSocialMedia } from '../social/socialAccountCleanup.js';

/**
 * In-app account deletion (App Store 5.1.1(v)).
 *
 * Order matters, every step is idempotent so a failed deletion can simply be retried:
 *   1. Files: Social media in R2 (social/<id>/) and the user's folders in Supabase Storage.
 *      A storage outage stops the deletion here, before anything else is gone.
 *   2. RevenueCat customer (best effort, only with REVENUECAT_SECRET_API_KEY). It does NOT cancel
 *      a store subscription; the app tells the user to cancel it in the store first.
 *   3. Rows without a foreign key to auth.users (Grow Coins, wallet, rejected points) and the one
 *      reference that would block the delete (beta_access_codes.used_by, ON DELETE NO ACTION).
 *   4. The auth user. Everything else goes with it (ON DELETE CASCADE / SET NULL).
 */

export const ACCOUNT_DELETION_CONFIRMATION = 'DELETE';

export const accountDeletionRequestSchema = z.object({
  confirmation: z.literal(ACCOUNT_DELETION_CONFIRMATION),
}).strict();

/** Supabase Storage buckets with one folder per user (<user_id>/...). */
export const USER_STORAGE_BUCKETS = ['profile-avatars', 'feedback-images'] as const;

export type AccountDeletionLogger = {
  info(details: Record<string, unknown>, message: string): void;
  warn(details: Record<string, unknown>, message: string): void;
};

export type AccountDeletionDependencies = {
  purgeMediaFiles(userId: string): Promise<number>;
  purgeStorageFolders(userId: string): Promise<number>;
  /** null when RevenueCat is not configured. */
  deleteBillingCustomer: ((userId: string) => Promise<void>) | null;
  deleteUnlinkedRows(userId: string): Promise<void>;
  deleteAuthUser(userId: string): Promise<void>;
  logger?: AccountDeletionLogger;
};

export type AccountDeletionResult = { deleted: true };

export type AccountDeletionService = {
  deleteAccount(user: { id: string }, body: unknown): Promise<AccountDeletionResult>;
};

const userIdSchema = z.string().uuid();

export function createAccountDeletionService(dependencies: AccountDeletionDependencies): AccountDeletionService {
  return {
    async deleteAccount(user, body) {
      accountDeletionRequestSchema.parse(body);
      const userId = userIdSchema.parse(user.id);

      let mediaFiles: number;
      let storageFiles: number;
      try {
        mediaFiles = await dependencies.purgeMediaFiles(userId);
        storageFiles = await dependencies.purgeStorageFolders(userId);
      } catch (error) {
        dependencies.logger?.warn({ step: 'files', error: errorName(error) }, 'Account deletion stopped: files could not be removed.');
        throw new AppError(503, 'ACCOUNT_DELETION_FAILED', 'Your account could not be deleted right now. Please try again later.');
      }

      if (dependencies.deleteBillingCustomer) {
        try {
          await dependencies.deleteBillingCustomer(userId);
        } catch (error) {
          // Purchase receipts stay with RevenueCat under a random id; not worth blocking the deletion.
          dependencies.logger?.warn({ step: 'billing', error: errorName(error) }, 'Account deletion: billing customer not removed.');
        }
      }

      try {
        await dependencies.deleteUnlinkedRows(userId);
        await dependencies.deleteAuthUser(userId);
      } catch (error) {
        dependencies.logger?.warn({ step: 'database', error: errorName(error) }, 'Account deletion stopped: database step failed.');
        throw new AppError(503, 'ACCOUNT_DELETION_FAILED', 'Your account could not be deleted right now. Please try again later.');
      }

      dependencies.logger?.info({ mediaFiles, storageFiles }, 'Account deleted.');
      return { deleted: true };
    },
  };
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown';
}

/** Removes every object below <bucket>/<userId>/ (recursively, in pages). */
export async function purgeSupabaseStorageFolders(
  supabase: Pick<SupabaseClient, 'storage'>,
  userId: string,
  buckets: readonly string[] = USER_STORAGE_BUCKETS,
): Promise<number> {
  const id = userIdSchema.parse(userId);
  let removed = 0;
  for (const bucket of buckets) {
    const paths = await listFolder(supabase, bucket, id);
    for (let index = 0; index < paths.length; index += 100) {
      const chunk = paths.slice(index, index + 100);
      const { error } = await supabase.storage.from(bucket).remove(chunk);
      if (error) throw new Error(`Storage remove failed in ${bucket}`);
      removed += chunk.length;
    }
  }
  return removed;
}

async function listFolder(supabase: Pick<SupabaseClient, 'storage'>, bucket: string, folder: string): Promise<string[]> {
  const paths: string[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.storage.from(bucket).list(folder, { limit: pageSize, offset });
    if (error) {
      // A missing bucket means there is nothing to delete in this environment.
      if (/not.?found/i.test(error.message ?? '')) return paths;
      throw new Error(`Storage list failed in ${bucket}`);
    }
    for (const entry of data ?? []) {
      const path = `${folder}/${entry.name}`;
      // Folders have no id; walk into them.
      if (entry.id === null || entry.id === undefined) paths.push(...await listFolder(supabase, bucket, path));
      else paths.push(path);
    }
    if (!data || data.length < pageSize) return paths;
  }
}

export async function deleteUnlinkedUserRows(pool: Pick<Pool, 'connect'>, userId: string): Promise<void> {
  const id = userIdSchema.parse(userId);
  const client = await pool.connect();
  try {
    await client.query('begin');
    const tables = await client.query<{ name: string }>(
      `select t.name from unnest($1::text[]) as t(name) where to_regclass('public.' || t.name) is not null`,
      [['grow_coin_ledger', 'grow_point_rejections', 'grow_wallets', 'beta_access_codes']],
    );
    const present = new Set(tables.rows.map((row) => row.name));
    for (const table of ['grow_coin_ledger', 'grow_point_rejections', 'grow_wallets']) {
      if (present.has(table)) await client.query(`delete from public.${table} where user_id = $1`, [id]);
    }
    if (present.has('beta_access_codes')) {
      await client.query('update public.beta_access_codes set used_by = null where used_by = $1', [id]);
    }
    await client.query('commit');
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** DELETE https://api.revenuecat.com/v1/subscribers/{app_user_id}; 404 counts as done. */
export function createRevenueCatCustomerDeleter(secretApiKey: string, fetchImpl: typeof fetch = fetch) {
  return async (userId: string): Promise<void> => {
    const response = await fetchImpl(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${secretApiKey}`, accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok && response.status !== 404) throw new Error(`RevenueCat delete failed with ${response.status}.`);
  };
}

export function createDefaultAccountDeletionService(logger?: AccountDeletionLogger): AccountDeletionService {
  return createAccountDeletionService({
    purgeMediaFiles: (userId) => purgeSocialMedia(userId),
    purgeStorageFolders: (userId) => purgeSupabaseStorageFolders(getSupabaseAdminClient(), userId),
    deleteBillingCustomer: config.REVENUECAT_SECRET_API_KEY ? createRevenueCatCustomerDeleter(config.REVENUECAT_SECRET_API_KEY) : null,
    deleteUnlinkedRows: (userId) => deleteUnlinkedUserRows(getPgPool(), userId),
    async deleteAuthUser(userId) {
      const { error } = await getSupabaseAdminClient().auth.admin.deleteUser(userId);
      if (error && !/not.?found/i.test(error.message ?? '')) throw new Error('Auth user delete failed');
    },
    logger,
  });
}
