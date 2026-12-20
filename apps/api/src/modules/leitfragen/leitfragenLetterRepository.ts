import type pg from 'pg';
import { getPgPool } from '../../db/client.js';

type Queryable = Pick<pg.Pool, 'query' | 'connect'>;

/** body is null while the letter is still sealed (deliver_at in the future, decided by the DB clock). */
export type LeitfragenLetterRow = {
  id: string;
  client_letter_id: string;
  body: string | null;
  deliver_at: string;
  opened_at: string | null;
  created_at: string;
};

export type CreateLetterResult =
  | { status: 'created' | 'existing'; letter: LeitfragenLetterRow }
  | { status: 'already_sealed' };

export type LeitfragenLetterRepository = {
  list(userId: string): Promise<LeitfragenLetterRow[]>;
  create(userId: string, input: { clientLetterId: string; body: string; deliverAt: string }): Promise<CreateLetterResult>;
  /** Marks a delivered letter as opened. null when it is foreign, missing or still sealed. */
  open(userId: string, letterId: string): Promise<LeitfragenLetterRow | null>;
  remove(userId: string, letterId: string): Promise<boolean>;
};

const toIso = (value: unknown): string => (value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString());

function mapRow(row: Record<string, unknown>): LeitfragenLetterRow {
  return {
    id: String(row.id),
    client_letter_id: String(row.client_letter_id),
    body: typeof row.body === 'string' ? row.body : null,
    deliver_at: toIso(row.deliver_at),
    opened_at: row.opened_at ? toIso(row.opened_at) : null,
    created_at: toIso(row.created_at),
  };
}

// The body only leaves the database once the letter has arrived.
const COLUMNS = `id, client_letter_id, deliver_at, opened_at, created_at,
  case when deliver_at <= now() then body else null end as body`;

export function createLeitfragenLetterRepository(db: Queryable | null = null): LeitfragenLetterRepository {
  const pool = () => db ?? getPgPool();

  return {
    async list(userId) {
      const result = await pool().query(
        `select ${COLUMNS} from public.leitfragen_letters where user_id = $1::uuid order by created_at desc`,
        [userId],
      );
      return result.rows.map(mapRow);
    },

    async create(userId, input) {
      const client = await pool().connect();
      try {
        await client.query('begin');
        // One writer per user: "only one sealed letter" cannot be a unique index (it depends on now()).
        await client.query("select pg_advisory_xact_lock(hashtextextended('leitfragen_letters:' || $1, 0))", [userId]);

        const existing = await client.query(
          `select ${COLUMNS} from public.leitfragen_letters where user_id = $1::uuid and client_letter_id = $2`,
          [userId, input.clientLetterId],
        );
        if (existing.rows[0]) {
          await client.query('commit');
          return { status: 'existing', letter: mapRow(existing.rows[0]) };
        }

        const sealed = await client.query(
          'select 1 from public.leitfragen_letters where user_id = $1::uuid and deliver_at > now() limit 1',
          [userId],
        );
        if (sealed.rows[0]) {
          await client.query('commit');
          return { status: 'already_sealed' };
        }

        const inserted = await client.query(
          `insert into public.leitfragen_letters (user_id, client_letter_id, body, deliver_at)
           values ($1::uuid, $2, $3, $4::timestamptz)
           returning ${COLUMNS}`,
          [userId, input.clientLetterId, input.body, input.deliverAt],
        );
        await client.query('commit');
        return { status: 'created', letter: mapRow(inserted.rows[0]) };
      } catch (error) {
        await client.query('rollback').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },

    async open(userId, letterId) {
      const result = await pool().query(
        `update public.leitfragen_letters
         set opened_at = coalesce(opened_at, now())
         where id = $2::uuid and user_id = $1::uuid and deliver_at <= now()
         returning ${COLUMNS}`,
        [userId, letterId],
      );
      return result.rows[0] ? mapRow(result.rows[0]) : null;
    },

    async remove(userId, letterId) {
      const result = await pool().query(
        'delete from public.leitfragen_letters where id = $2::uuid and user_id = $1::uuid',
        [userId, letterId],
      );
      return (result.rowCount ?? 0) > 0;
    },
  };
}
