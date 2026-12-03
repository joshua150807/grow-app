import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import type { RunImportItem, RunSource } from './runSchemas.js';

export type RunRecord = {
  id: string;
  source: RunSource;
  external_id: string;
  source_app_name: string | null;
  source_app_id: string | null;
  started_at: string;
  ended_at: string;
  duration_seconds: number;
  distance_meters: number | null;
  created_at: string;
  updated_at: string;
};

export type RunUpsertResult = {
  created: number;
  updated: number;
  unchanged: number;
};

export type RunListOptions = {
  limit: number;
  before?: string;
};

export type RunRepository = {
  upsertMany(userId: string, runs: RunImportItem[]): Promise<RunUpsertResult>;
  list(userId: string, options: RunListOptions): Promise<RunRecord[]>;
};

type Queryable = Pick<pg.Pool, 'query'>;

const runColumns = `
  id, source, external_id, source_app_name, source_app_id,
  started_at, ended_at, duration_seconds, distance_meters, created_at, updated_at
`;

function toIso(value: unknown): string {
  return new Date(value as string | Date).toISOString();
}

export function mapRunRow(row: Record<string, unknown>): RunRecord {
  return {
    id: String(row.id),
    source: String(row.source) as RunSource,
    external_id: String(row.external_id),
    source_app_name: typeof row.source_app_name === 'string' ? row.source_app_name : null,
    source_app_id: typeof row.source_app_id === 'string' ? row.source_app_id : null,
    started_at: toIso(row.started_at),
    ended_at: toIso(row.ended_at),
    duration_seconds: Number(row.duration_seconds),
    distance_meters: row.distance_meters === null || row.distance_meters === undefined
      ? null
      : Number(row.distance_meters),
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
  };
}

export function createRunRepository(db: Queryable = getPgPool()): RunRepository {
  return {
    async upsertMany(userId, runs) {
      // Ein Statement für den ganzen Batch: idempotent über (user_id, source, external_id).
      // Unveränderte Zeilen werden nicht angefasst (kein updated_at-Bump) und daher nicht zurückgegeben.
      const result = await db.query<{ created: boolean }>(
        `insert into public.run_activities (
           user_id, source, external_id, source_app_name, source_app_id,
           started_at, ended_at, duration_seconds, distance_meters
         )
         select
           $1::uuid, r.source, r.external_id, r.source_app_name, r.source_app_id,
           r.started_at, r.ended_at, r.duration_seconds, r.distance_meters
         from jsonb_to_recordset($2::jsonb) as r(
           source text,
           external_id text,
           source_app_name text,
           source_app_id text,
           started_at timestamptz,
           ended_at timestamptz,
           duration_seconds integer,
           distance_meters numeric
         )
         on conflict (user_id, source, external_id) do update set
           source_app_name = excluded.source_app_name,
           source_app_id = excluded.source_app_id,
           started_at = excluded.started_at,
           ended_at = excluded.ended_at,
           duration_seconds = excluded.duration_seconds,
           distance_meters = excluded.distance_meters,
           updated_at = now()
         where (
           run_activities.source_app_name,
           run_activities.source_app_id,
           run_activities.started_at,
           run_activities.ended_at,
           run_activities.duration_seconds,
           run_activities.distance_meters
         ) is distinct from (
           excluded.source_app_name,
           excluded.source_app_id,
           excluded.started_at,
           excluded.ended_at,
           excluded.duration_seconds,
           excluded.distance_meters
         )
         returning (xmax = 0) as created`,
        [userId, JSON.stringify(runs)],
      );
      const created = result.rows.filter((row) => row.created === true).length;
      const updated = result.rows.length - created;
      return { created, updated, unchanged: runs.length - created - updated };
    },

    async list(userId, options) {
      const params: unknown[] = [userId, options.limit];
      let beforeClause = '';
      if (options.before) {
        params.push(options.before);
        beforeClause = 'and started_at < $3::timestamptz';
      }
      const result = await db.query(
        `select ${runColumns}
         from public.run_activities
         where user_id = $1 ${beforeClause}
         order by started_at desc, id desc
         limit $2`,
        params,
      );
      return result.rows.map((row) => mapRunRow(row as Record<string, unknown>));
    },
  };
}
