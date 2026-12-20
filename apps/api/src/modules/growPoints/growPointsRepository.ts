import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import { FEEDBACK, POINTS_HOLD_HOURS } from './growPointRules.js';

type Queryable = Pick<pg.Pool, 'query'>;

export type GrantInput = {
  userId: string;
  reason: string;
  points: number;
  idempotencyKey: string;
  dailyPointsLimit: number | null;
  refType?: string | null;
  refId?: string | null;
  metadata?: Record<string, unknown> | null;
};

export type GrantStatus = 'granted' | 'duplicate' | 'daily_limit' | 'invalid' | 'video_not_found' | 'no_feedback';

export type GrantResult = { awarded: boolean; points: number; status: GrantStatus };

export type WalletSnapshot = {
  balance: number;
  pendingPoints: number;
  coins: number;
  lifetimeCoins: number;
  todayByReason: Record<string, number>;
  recentAwards: Array<{
    reason: string;
    points: number;
    refType: string | null;
    refId: string | null;
    createdAt: string;
  }>;
};

export type ConvertStatus = 'converted' | 'duplicate' | 'insufficient_points' | 'invalid' | 'profile_not_found';

export type ConvertResult = { status: ConvertStatus; coinsBalance: number; pointsBalance: number; availablePoints: number };

export type GrowPointsRepository = {
  grant(input: GrantInput): Promise<GrantResult>;
  awardVideo(userId: string, videoId: string): Promise<GrantResult>;
  findRewardableFeedback(userId: string): Promise<{ id: string; message: string } | null>;
  lastAwardAt(userId: string, reason: string): Promise<Date | null>;
  hasAward(idempotencyKey: string): Promise<boolean>;
  recordRejection(userId: string, action: string, reasonCode: string, metadata?: Record<string, unknown>): Promise<void>;
  getWallet(userId: string): Promise<WalletSnapshot>;
  convert(userId: string, coins: number, idempotencyKey: string, pointsPerCoin: number): Promise<ConvertResult>;
};

const toNumber = (value: unknown): number => {
  const parsed = typeof value === 'string' ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : 0;
};

const toIso = (value: unknown): string => (value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString());

// Direct Postgres (AGENTS.md: backend-only tables via getPgPool, PostgREST schema cache issues).
export function createGrowPointsRepository(db: Queryable | null = null): GrowPointsRepository {
  const pool = () => db ?? getPgPool();

  return {
    async grant(input) {
      const result = await pool().query<{ awarded: boolean; points: number; status: GrantStatus }>(
        `select awarded, points, status
         from public.grow_points_grant($1::uuid, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
        [
          input.userId,
          input.reason,
          input.points,
          input.idempotencyKey,
          input.dailyPointsLimit,
          input.refType ?? null,
          input.refId ?? null,
          input.metadata ? JSON.stringify(input.metadata) : null,
        ],
      );
      const row = result.rows[0];
      return { awarded: Boolean(row?.awarded), points: toNumber(row?.points), status: row?.status ?? 'invalid' };
    },

    async awardVideo(userId, videoId) {
      const result = await pool().query<{ awarded: boolean; points: number; status: GrantStatus }>(
        'select awarded, points, status from public.grow_points_award_video($1::uuid, $2::uuid)',
        [userId, videoId],
      );
      const row = result.rows[0];
      return { awarded: Boolean(row?.awarded), points: toNumber(row?.points), status: row?.status ?? 'invalid' };
    },

    async findRewardableFeedback(userId) {
      const result = await pool().query<{ id: string; message: string | null }>(
        `select f.id, f.message
         from public.feedback f
         where f.user_id = $1::uuid
           and f.created_at >= now() - make_interval(mins => $2)
           and not exists (
             select 1 from public.grow_points_log l where l.idempotency_key = 'feedback_sent:' || f.id::text
           )
         order by f.created_at desc
         limit 1`,
        [userId, FEEDBACK.maxAgeMinutes],
      );
      const row = result.rows[0];
      return row ? { id: String(row.id), message: row.message ?? '' } : null;
    },

    async lastAwardAt(userId, reason) {
      const result = await pool().query<{ created_at: Date | string }>(
        `select created_at from public.grow_points_log
         where user_id = $1::uuid and reason = $2 and points > 0 and status = 'granted'
         order by created_at desc limit 1`,
        [userId, reason],
      );
      return result.rows[0] ? new Date(toIso(result.rows[0].created_at)) : null;
    },

    async hasAward(idempotencyKey) {
      const result = await pool().query('select 1 from public.grow_points_log where idempotency_key = $1 limit 1', [idempotencyKey]);
      return (result.rowCount ?? 0) > 0;
    },

    async recordRejection(userId, action, reasonCode, metadata) {
      await pool().query(
        `insert into public.grow_point_rejections (user_id, action, reason_code, metadata)
         values ($1::uuid, $2, $3, $4::jsonb)`,
        [userId, action, reasonCode, metadata ? JSON.stringify(metadata) : null],
      );
    },

    async getWallet(userId) {
      const [profile, pending, wallet, today, recent] = await Promise.all([
        pool().query<{ grow_points: number | null }>('select grow_points from public.profiles where id = $1::uuid', [userId]),
        pool().query<{ total: string | number | null }>(
          `select coalesce(sum(points), 0) as total from public.grow_points_log
           where user_id = $1::uuid and points > 0 and status = 'granted'
             and created_at > now() - make_interval(hours => $2)`,
          [userId, POINTS_HOLD_HOURS],
        ),
        pool().query<{ coins_balance: number; lifetime_coins: number }>(
          'select coins_balance, lifetime_coins from public.grow_wallets where user_id = $1::uuid',
          [userId],
        ),
        pool().query<{ reason: string; total: string | number }>(
          `select reason, coalesce(sum(points), 0) as total from public.grow_points_log
           where user_id = $1::uuid and points > 0 and status = 'granted'
             and created_at >= public.grow_points_day_start()
           group by reason`,
          [userId],
        ),
        pool().query<{ reason: string; points: number; ref_type: string | null; ref_id: string | null; created_at: Date | string }>(
          `select reason, points, ref_type, ref_id, created_at from public.grow_points_log
           where user_id = $1::uuid and status = 'granted'
           order by created_at desc limit 10`,
          [userId],
        ),
      ]);

      return {
        balance: Math.max(0, toNumber(profile.rows[0]?.grow_points)),
        pendingPoints: toNumber(pending.rows[0]?.total),
        coins: toNumber(wallet.rows[0]?.coins_balance),
        lifetimeCoins: toNumber(wallet.rows[0]?.lifetime_coins),
        todayByReason: Object.fromEntries(today.rows.map((row) => [row.reason, toNumber(row.total)])),
        recentAwards: recent.rows.map((row) => ({
          reason: row.reason,
          points: toNumber(row.points),
          refType: row.ref_type,
          refId: row.ref_id,
          createdAt: toIso(row.created_at),
        })),
      };
    },

    async convert(userId, coins, idempotencyKey, pointsPerCoin) {
      const result = await pool().query<{ status: ConvertStatus; coins_balance: number; points_balance: number; available_points: number }>(
        'select status, coins_balance, points_balance, available_points from public.grow_coins_convert($1::uuid, $2, $3, $4, $5)',
        [userId, coins, idempotencyKey, pointsPerCoin, POINTS_HOLD_HOURS],
      );
      const row = result.rows[0];
      return {
        status: row?.status ?? 'invalid',
        coinsBalance: toNumber(row?.coins_balance),
        pointsBalance: toNumber(row?.points_balance),
        availablePoints: toNumber(row?.available_points),
      };
    },
  };
}
