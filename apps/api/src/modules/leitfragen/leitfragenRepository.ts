import type pg from 'pg';
import { getPgPool } from '../../db/client.js';

type Queryable = Pick<pg.Pool, 'query'>;

export type LeitfragenAnswerRow = {
  id: string;
  question_key: string;
  answer: string;
  created_at: string;
  updated_at: string;
  quality_status: 'approved' | 'rejected' | null;
  awarded_at: string | null;
};

export type LeitfragenRepository = {
  list(userId: string): Promise<LeitfragenAnswerRow[]>;
  upsert(userId: string, questionKey: string, answer: string): Promise<LeitfragenAnswerRow>;
  setQuality(userId: string, questionKey: string, status: 'approved' | 'rejected', reason: string | null): Promise<void>;
  markAwarded(userId: string, questionKey: string): Promise<void>;
};

const toIso = (value: unknown): string => (value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString());

function mapRow(row: Record<string, unknown>): LeitfragenAnswerRow {
  return {
    id: String(row.id),
    question_key: String(row.question_key),
    answer: typeof row.answer === 'string' ? row.answer : '',
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
    quality_status: row.quality_status === 'approved' || row.quality_status === 'rejected' ? row.quality_status : null,
    awarded_at: row.awarded_at ? toIso(row.awarded_at) : null,
  };
}

const COLUMNS = 'id, question_key, answer, created_at, updated_at, quality_status, awarded_at';

export function createLeitfragenRepository(db: Queryable | null = null): LeitfragenRepository {
  const pool = () => db ?? getPgPool();
  return {
    async list(userId) {
      const result = await pool().query(
        `select ${COLUMNS} from public.leitfragen_answers where user_id = $1::uuid order by created_at asc`,
        [userId],
      );
      return result.rows.map(mapRow);
    },

    async upsert(userId, questionKey, answer) {
      // Server clock for updated_at (the old client wrote its device time). A changed answer loses its
      // quality verdict unless it was already rewarded (edits never earn points twice).
      const result = await pool().query(
        `insert into public.leitfragen_answers (user_id, question_key, answer, updated_at)
         values ($1::uuid, $2, $3, now())
         on conflict (user_id, question_key) do update set
           answer = excluded.answer,
           updated_at = now(),
           quality_status = case
             when public.leitfragen_answers.awarded_at is not null then public.leitfragen_answers.quality_status
             when public.leitfragen_answers.answer is distinct from excluded.answer then null
             else public.leitfragen_answers.quality_status
           end
         returning ${COLUMNS}`,
        [userId, questionKey, answer],
      );
      return mapRow(result.rows[0]);
    },

    async setQuality(userId, questionKey, status, reason) {
      await pool().query(
        `update public.leitfragen_answers
         set quality_status = $3, quality_reason = $4, quality_checked_at = now()
         where user_id = $1::uuid and question_key = $2`,
        [userId, questionKey, status, reason ? reason.slice(0, 500) : null],
      );
    },

    async markAwarded(userId, questionKey) {
      await pool().query(
        `update public.leitfragen_answers set awarded_at = coalesce(awarded_at, now())
         where user_id = $1::uuid and question_key = $2`,
        [userId, questionKey],
      );
    },
  };
}
