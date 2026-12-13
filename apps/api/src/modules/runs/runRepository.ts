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
  training_session_id: string | null;
  training_day_id: string | null;
  training_day_name: string | null;
  training_session_v2_id: string | null;
  training_plan_id: string | null;
  training_unit_id: string | null;
  training_unit_name: string | null;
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

export type RunTrainingDay = {
  id: string;
  plan_id: string;
  name: string;
  day_type: string;
};

export type RunTrainingUnitV2 = {
  id: string;
  plan_id: string;
  name: string;
  unit_type: string;
};

export type RunSessionValues = {
  durationMinutes: number;
  distanceKm: number | null;
  pace: string | null;
};

export type RunRepository = {
  upsertMany(userId: string, runs: RunImportItem[]): Promise<RunUpsertResult>;
  list(userId: string, options: RunListOptions): Promise<RunRecord[]>;
  find(userId: string, runId: string): Promise<RunRecord | null>;
  findTrainingDay(userId: string, dayId: string): Promise<RunTrainingDay | null>;
  /** Legt atomar eine Laufeinheit an und verknüpft sie. false = Lauf war schon zugeordnet. */
  assignToDay(userId: string, runId: string, day: RunTrainingDay, values: RunSessionValues): Promise<boolean>;
  findTrainingUnitV2(userId: string, planId: string, unitId: string): Promise<RunTrainingUnitV2 | null>;
  /** Verknüpft den Lauf mit einer V2-Einheit. false = Lauf ist schon anders zugeordnet. */
  linkSessionV2(userId: string, runId: string, sessionId: string): Promise<boolean>;
};

type Queryable = Pick<pg.Pool, 'query'>;

// Lauf + (falls zugeordnet) Einheit und Trainingstag (alter Plan) bzw. V2-Einheit. Die Joins
// sind zusätzlich an den Nutzer gebunden, damit nie fremde Namen auftauchen.
const runSelect = `
  select
    run.id, run.source, run.external_id, run.source_app_name, run.source_app_id,
    run.started_at, run.ended_at, run.duration_seconds, run.distance_meters,
    run.training_session_id::text as training_session_id,
    session.day_id::text as training_day_id,
    day.name as training_day_name,
    run.training_session_v2_id::text as training_session_v2_id,
    session_v2.plan_id::text as training_plan_id,
    session_v2.source_unit_id::text as training_unit_id,
    session_v2.unit_name as training_unit_name,
    run.created_at, run.updated_at
  from public.run_activities as run
  left join public.training_sessions as session
    on session.id = run.training_session_id
   and session.user_id = run.user_id
  left join public.training_days as day
    on day.id = session.day_id
  left join public.training_sessions_v2 as session_v2
    on session_v2.id = run.training_session_v2_id
   and session_v2.user_id = run.user_id
`;

function toIso(value: unknown): string {
  return new Date(value as string | Date).toISOString();
}

function nullableText(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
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
    training_session_id: nullableText(row.training_session_id),
    training_day_id: nullableText(row.training_day_id),
    training_day_name: typeof row.training_day_name === 'string' ? row.training_day_name : null,
    training_session_v2_id: nullableText(row.training_session_v2_id),
    training_plan_id: nullableText(row.training_plan_id),
    training_unit_id: nullableText(row.training_unit_id),
    training_unit_name: typeof row.training_unit_name === 'string' ? row.training_unit_name : null,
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
        beforeClause = 'and run.started_at < $3::timestamptz';
      }
      const result = await db.query(
        `${runSelect}
         where run.user_id = $1 ${beforeClause}
         order by run.started_at desc, run.id desc
         limit $2`,
        params,
      );
      return result.rows.map((row) => mapRunRow(row as Record<string, unknown>));
    },

    async find(userId, runId) {
      const result = await db.query(
        `${runSelect}
         where run.user_id = $1 and run.id = $2::uuid`,
        [userId, runId],
      );
      return result.rows[0] ? mapRunRow(result.rows[0] as Record<string, unknown>) : null;
    },

    async findTrainingDay(userId, dayId) {
      // Vergleich als Text: funktioniert für uuid- und bigint-IDs, Ownership über den Plan.
      const result = await db.query(
        `select day.id::text as id, day.plan_id::text as plan_id, day.name,
                coalesce(day.day_type, 'gym') as day_type
         from public.training_days as day
         join public.training_plans as plan on plan.id = day.plan_id
         where day.id::text = $2 and plan.user_id = $1`,
        [userId, dayId],
      );
      const row = result.rows[0] as Record<string, unknown> | undefined;
      if (!row) return null;
      return {
        id: String(row.id),
        plan_id: String(row.plan_id),
        name: String(row.name ?? ''),
        day_type: String(row.day_type),
      };
    },

    async assignToDay(userId, runId, day, values) {
      // Ein Statement = eine Transaktion. Die Einheit wird nur angelegt, wenn der Lauf
      // dem Nutzer gehört und noch frei ist; FOR UPDATE verhindert doppelte Zuordnung.
      const result = await db.query(
        `with target as (
           select id, started_at
           from public.run_activities
           where id = $1::uuid and user_id = $2::uuid
             and training_session_id is null and training_session_v2_id is null
           for update
         ),
         day as (
           select day.id, day.plan_id
           from public.training_days as day
           join public.training_plans as plan on plan.id = day.plan_id
           where day.id::text = $3 and plan.user_id = $2::uuid
         ),
         inserted as (
           insert into public.training_sessions (
             user_id, plan_id, day_id, session_type, note, performed_at,
             run_duration_minutes, run_distance_km, run_pace
           )
           select $2::uuid, day.plan_id, day.id, 'run', null, target.started_at,
                  $4::integer, $5::numeric, $6::text
           from target cross join day
           returning id
         )
         update public.run_activities as run
            set training_session_id = inserted.id,
                updated_at = now()
           from inserted
          where run.id = $1::uuid and run.user_id = $2::uuid
         returning run.id`,
        [runId, userId, day.id, values.durationMinutes, values.distanceKm, values.pace],
      );
      return result.rows.length === 1;
    },

    async findTrainingUnitV2(userId, planId, unitId) {
      // Nur Ownership, wie beim normalen V2-Speichern: auch Einheiten älterer Revisionen zählen.
      const result = await db.query(
        `select unit.id::text as id, unit.plan_id::text as plan_id, unit.name, unit.unit_type
         from public.training_plan_units_v2 as unit
         where unit.id = $1::uuid and unit.plan_id = $2::uuid and unit.user_id = $3::uuid`,
        [unitId, planId, userId],
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        id: String(row.id),
        plan_id: String(row.plan_id),
        name: String(row.name),
        unit_type: String(row.unit_type),
      };
    },

    async linkSessionV2(userId, runId, sessionId) {
      // Die Einheit muss dem Nutzer gehören; der Lauf darf noch keiner anderen Einheit gehören.
      const result = await db.query(
        `update public.run_activities as run
            set training_session_v2_id = session.id, updated_at = now()
           from public.training_sessions_v2 as session
          where run.id = $1::uuid and run.user_id = $2::uuid
            and session.id = $3::uuid and session.user_id = $2::uuid
            and run.training_session_id is null
            and (run.training_session_v2_id is null or run.training_session_v2_id = session.id)
          returning run.id`,
        [runId, userId, sessionId],
      );
      return result.rows.length === 1;
    },
  };
}
