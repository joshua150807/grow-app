import type pg from 'pg';
import { getPgPool } from '../../db/client.js';

export type EntitlementSource = 'revenuecat' | 'app_store' | 'play_store' | 'admin_grant';
export type EntitlementStatus = 'active' | 'billing_issue' | 'expired' | 'revoked';
export type EntitlementPeriodType = 'normal' | 'trial' | 'intro' | 'grant';

export type EntitlementRow = {
  user_id: string;
  entitlement: 'premium';
  source: EntitlementSource;
  status: EntitlementStatus;
  period_type: EntitlementPeriodType;
  expires_at: string | null;
  will_renew: boolean;
  store: string | null;
  product_id: string | null;
  original_transaction_id: string | null;
  last_event_at: string | null;
};

export type EntitlementUpsert = {
  userId: string;
  source: EntitlementSource;
  status: EntitlementStatus;
  periodType: EntitlementPeriodType;
  expiresAt: string | null;
  willRenew: boolean;
  store: string | null;
  productId: string | null;
  originalTransactionId: string | null;
  /** Older events than the stored one never overwrite newer state. */
  eventAt: string | null;
};

export type EntitlementEventInsert = {
  eventId: string;
  provider: 'revenuecat' | 'admin';
  eventType: string;
  userId: string | null;
  appUserId: string | null;
  productId: string | null;
  environment: 'PRODUCTION' | 'SANDBOX' | null;
  expiresAt: string | null;
  eventAt: string | null;
  actorUserId: string | null;
  note: string | null;
  outcome: 'applied' | 'ignored' | 'unknown_user';
};

export type EntitlementRepository = {
  getEntitlement(userId: string): Promise<EntitlementRow | null>;
  userExists(userId: string): Promise<boolean>;
  /** Inserts the event once. Returns false when the event id was seen before (idempotency). */
  recordEvent(event: EntitlementEventInsert): Promise<boolean>;
  /** Writes the state unless a newer event already wrote it. Returns whether it was written. */
  upsertEntitlement(input: EntitlementUpsert): Promise<boolean>;
  revokeEntitlement(userId: string): Promise<boolean>;
};

type Queryable = Pick<pg.Pool, 'query'>;

const columns = `user_id, entitlement, source, status, period_type, expires_at::text as expires_at, will_renew,
  store, product_id, original_transaction_id, last_event_at::text as last_event_at`;

export function createEntitlementRepository(db: Queryable | null = null): EntitlementRepository {
  const pool = () => db ?? getPgPool();

  return {
    async getEntitlement(userId) {
      const result = await pool().query<EntitlementRow>(
        `select ${columns} from public.user_entitlements where user_id = $1::uuid and entitlement = 'premium'`,
        [userId],
      );
      return result.rows[0] ?? null;
    },

    async userExists(userId) {
      const result = await pool().query('select 1 from auth.users where id = $1::uuid', [userId]);
      return (result.rowCount ?? 0) > 0;
    },

    async recordEvent(event) {
      const result = await pool().query(
        `insert into public.entitlement_events (
           event_id, provider, event_type, user_id, app_user_id, product_id, environment,
           expires_at, event_at, actor_user_id, note, outcome
         ) values ($1, $2, $3, $4::uuid, $5, $6, $7, $8::timestamptz, $9::timestamptz, $10::uuid, $11, $12)
         on conflict (event_id) do nothing`,
        [
          event.eventId, event.provider, event.eventType, event.userId, event.appUserId, event.productId,
          event.environment, event.expiresAt, event.eventAt, event.actorUserId, event.note, event.outcome,
        ],
      );
      return (result.rowCount ?? 0) > 0;
    },

    async upsertEntitlement(input) {
      // A late webhook (retry of an older event) must not roll back a newer purchase or expiry.
      const result = await pool().query(
        `insert into public.user_entitlements as e (
           user_id, entitlement, source, status, period_type, expires_at, will_renew, store, product_id,
           original_transaction_id, last_event_at
         ) values ($1::uuid, 'premium', $2, $3, $4, $5::timestamptz, $6, $7, $8, $9, $10::timestamptz)
         on conflict (user_id, entitlement) do update set
           source = excluded.source,
           status = excluded.status,
           period_type = excluded.period_type,
           expires_at = excluded.expires_at,
           will_renew = excluded.will_renew,
           store = excluded.store,
           product_id = excluded.product_id,
           original_transaction_id = coalesce(excluded.original_transaction_id, e.original_transaction_id),
           last_event_at = excluded.last_event_at,
           updated_at = now()
         where e.last_event_at is null
            or excluded.last_event_at is null
            or excluded.last_event_at >= e.last_event_at`,
        [
          input.userId, input.source, input.status, input.periodType, input.expiresAt, input.willRenew,
          input.store, input.productId, input.originalTransactionId, input.eventAt,
        ],
      );
      return (result.rowCount ?? 0) > 0;
    },

    async revokeEntitlement(userId) {
      const result = await pool().query(
        `update public.user_entitlements
         set status = 'revoked', will_renew = false, last_event_at = now(), updated_at = now()
         where user_id = $1::uuid and entitlement = 'premium' and status <> 'revoked'`,
        [userId],
      );
      return (result.rowCount ?? 0) > 0;
    },
  };
}
