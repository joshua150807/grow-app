import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { createExerciseLibraryRepository } from '../src/modules/exerciseLibrary/exerciseLibraryRepository.js';
import { createExerciseLibraryService } from '../src/modules/exerciseLibrary/exerciseLibraryService.js';
import { createTrainingExerciseRepository } from '../src/modules/trainingExercises/trainingExerciseRepository.js';
import { createTrainingExerciseService } from '../src/modules/trainingExercises/trainingExerciseService.js';

const expectedDatabaseName = 'grow_api_integration_test';
const expectedPort = '55432';
const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const privateId = '33333333-3333-4333-8333-333333333333';
const verify: AuthTokenVerifier = async (token) => token === 'user-a'
  ? { id: userA, email: null, role: 'authenticated' }
  : token === 'user-b' ? { id: userB, email: null, role: 'authenticated' } : null;
const headersA = { authorization: 'Bearer user-a' };
const headersB = { authorization: 'Bearer user-b' };

const tables = [
  'training_exercise_favorites_v2',
  'training_session_sets_v2', 'training_session_exercises_v2', 'training_sessions_v2',
  'training_exercise_alternatives_v2', 'training_template_target_sets_v2',
  'training_template_exercises_v2', 'training_template_units_v2',
  'training_template_revisions_v2', 'training_templates_v2',
  'training_plan_cycle_states_v2', 'training_plan_activations_v2',
  'training_weekly_goal_versions_v2', 'training_plan_target_sets_v2',
  'training_plan_exercises_v2', 'training_plan_units_v2',
  'training_plan_revisions_v2', 'training_plans_v2', 'training_exercises_v2',
];
const prerequisites = [
  '20260726180000_training_v2_plan_core.sql',
  '20260726190000_training_v2_exercise_catalog_foundation.sql',
  '20260726200000_training_v2_system_exercise_catalog.sql',
  '20260726210000_training_v2_activation_start_date.sql',
  '20260728210635_training_v2_template_provenance.sql',
  '20260729060000_training_v2_private_exercise_name_uniqueness.sql',
  // Adds the 20 exercises of the Grow plans (110 system exercises before the library).
  '20260730120000_training_v2_grow_template_library.sql',
  '20260731090000_training_v2_session_core.sql',
];
const LIBRARY = '../../../supabase/migrations/20270112120000_training_v2_exercise_library.sql';
const ROLLBACK = '../../../docs/training/rollback_training_v2_exercise_library.sql';

function guardedUrl(): string {
  const value = process.env.TEST_DATABASE_URL;
  if (!value || process.env.ALLOW_INTEGRATION_DB_RESET !== 'true') {
    throw new Error('Guarded local integration database configuration is required.');
  }
  const url = new URL(value);
  if (
    url.hostname !== '127.0.0.1'
    || url.port !== expectedPort
    || decodeURIComponent(url.pathname.slice(1)) !== expectedDatabaseName
  ) throw new Error('Exercise library integration tests only allow the guarded local database.');
  if (process.env.DATABASE_URL === value) throw new Error('TEST_DATABASE_URL must not equal DATABASE_URL.');
  return value;
}

const sqlFile = (relative: string) => readFile(new URL(relative, import.meta.url), 'utf8');

async function dropSchema(pool: Pool) {
  await pool.query(`drop table if exists ${tables.map((table) => `public.${table}`).join(',')} cascade`);
  for (const fn of [
    'prevent_training_v2_session_update()', 'set_training_v2_updated_at()', 'prevent_training_v2_revision_update()',
    'is_training_v2_clean_text_array(text[])', 'prevent_training_v2_exercise_identity_update()',
    'prevent_training_v2_system_exercise_update()', 'is_training_v2_system_muscle(text)',
    'is_training_v2_system_equipment(text)', 'is_training_v2_system_muscle_array(text[])',
    'is_training_v2_system_equipment_array(text[])',
  ]) await pool.query(`drop function if exists public.${fn} cascade`);
}

describe('training V2 exercise library PostgreSQL integration', () => {
  let pool: Pool;
  let server: ReturnType<typeof buildApp>;

  beforeAll(async () => {
    pool = new Pool({ connectionString: guardedUrl() });
    await dropSchema(pool);
    await pool.query(`
      create schema if not exists auth;
      do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
      do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
      do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
      drop table if exists auth.users cascade;
      create table auth.users(id uuid primary key);
    `);
    for (const file of prerequisites) await pool.query(await sqlFile(`../../../supabase/migrations/${file}`));
    // Applied twice: the migration must be re-runnable.
    await pool.query(await sqlFile(LIBRARY));
    await pool.query(await sqlFile(LIBRARY));
    await pool.query('insert into auth.users(id) values ($1),($2)', [userA, userB]);
    await pool.query(`
      insert into public.training_exercises_v2(id,scope,owner_user_id,status,category,load_type,name,main_muscle,equipment)
      values ($1,'user',$2,'active','strength','total_weight','Geheime Brustübung','chest',array['barbell'])
    `, [privateId, userB]);
    server = buildApp({
      authTokenVerifier: verify,
      rateLimit: { disabled: true },
      exerciseLibraryService: createExerciseLibraryService({ repository: createExerciseLibraryRepository(pool), storage: null }),
      trainingExerciseService: createTrainingExerciseService(createTrainingExerciseRepository(pool)),
    });
  });

  afterAll(async () => {
    if (server) await server.close();
    if (!pool) return;
    try {
      await dropSchema(pool);
      await pool.query('drop table if exists auth.users cascade');
    } finally {
      await pool.end();
    }
  });

  it('adds 65 exercises and gives all 175 system exercises (incl. the Grow plan ones) content, a level and valid goals', async () => {
    const { rows } = await pool.query(`
      select count(*)::int as total,
             count(*) filter (where cardinality(goals) > 0)::int as with_goals,
             count(*) filter (where coalesce(execution_instructions, '') <> '' and coalesce(common_mistakes, '') <> '')::int as with_text,
             count(*) filter (where difficulty in ('beginner', 'intermediate', 'advanced'))::int as with_level
        from public.training_exercises_v2 where scope = 'system' and status = 'active'`);
    expect(rows[0]).toEqual({ total: 175, with_goals: 171, with_text: 175, with_level: 175 });
    const goals = await pool.query(`select distinct unnest(goals) as goal from public.training_exercises_v2 order by 1`);
    expect(goals.rows.map((row) => row.goal)).toEqual(['mobility', 'muscle_building', 'rehab', 'strength']);
  });

  it('keeps the favorites table backend-only', async () => {
    const rls = await pool.query(`select relrowsecurity from pg_class where oid = 'public.training_exercise_favorites_v2'::regclass`);
    expect(rls.rows[0].relrowsecurity).toBe(true);
    for (const role of ['anon', 'authenticated']) {
      const privilege = await pool.query(`select has_table_privilege($1, 'public.training_exercise_favorites_v2', 'select') as allowed`, [role]);
      expect(privilege.rows[0].allowed, role).toBe(false);
    }
  });

  it('serves the library home, filters and details without private exercises of others', async () => {
    const home = await server.inject({ method: 'GET', url: '/v1/training/library/home', headers: headersA });
    expect(home.statusCode).toBe(200);
    const body = home.json();
    expect(body.muscle_groups.reduce((sum: number, group: { count: number }) => sum + group.count, 0)).toBeGreaterThan(120);
    expect(body.popular.length).toBe(10);

    const chest = await server.inject({ method: 'GET', url: '/v1/training/library/exercises?muscle_group=chest', headers: headersA });
    expect(chest.json().exercises.map((card: { id: string }) => card.id)).not.toContain(privateId);
    const search = await server.inject({ method: 'GET', url: '/v1/training/library/exercises?q=Geheime', headers: headersB });
    expect(search.json().exercises).toEqual([]);
    expect((await server.inject({ method: 'GET', url: `/v1/training/library/exercises/${privateId}`, headers: headersB })).statusCode).toBe(404);

    const rehab = await server.inject({ method: 'GET', url: '/v1/training/library/exercises?goal=rehab', headers: headersA });
    expect(rehab.json().exercises.length).toBe(30);
    expect(rehab.json().next_offset).toBe(30);

    const first = body.popular[0];
    const detail = await server.inject({ method: 'GET', url: `/v1/training/library/exercises/${first.id}`, headers: headersA });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().exercise.steps.length).toBeGreaterThan(1);
  });

  it('does not list Grow plan exercises without fixed equipment as bodyweight exercises', async () => {
    const ids = await pool.query(`select id::text from public.training_exercises_v2 where system_key in ('shoulder_press', 'hip_thrust', 'push_up', 'dip')`);
    const response = await server.inject({ method: 'GET', url: `/v1/training/library/exercises?ids=${ids.rows.map((row) => row.id).join(',')}`, headers: headersA });
    const groups = Object.fromEntries(response.json().exercises.map((card: { name: string; equipment_groups: string[] }) => [card.name, card.equipment_groups]));
    expect(groups['Schulterdrücken']).toEqual([]);
    expect(groups['Hip Thrust']).toEqual([]);
    expect(groups['Liegestütz']).toContain('bodyweight');
    expect(groups['Dips']).toEqual(['bodyweight', 'other']);
    const bodyweight = await server.inject({ method: 'GET', url: '/v1/training/library/exercises?equipment_group=bodyweight&q=Schulterdrücken', headers: headersA });
    expect(bodyweight.json().exercises.map((card: { name: string }) => card.name)).not.toContain('Schulterdrücken');
  });

  it('stores favorites per user and refuses private exercises', async () => {
    const { rows } = await pool.query(`select id::text from public.training_exercises_v2 where system_key = 'bird_dog'`);
    const birdDog = rows[0].id;
    expect((await server.inject({ method: 'PUT', url: `/v1/training/library/favorites/${birdDog}`, headers: headersA })).statusCode).toBe(200);
    expect((await server.inject({ method: 'PUT', url: `/v1/training/library/favorites/${birdDog}`, headers: headersA })).statusCode).toBe(200);
    expect((await server.inject({ method: 'PUT', url: `/v1/training/library/favorites/${privateId}`, headers: headersA })).statusCode).toBe(404);
    const mine = await server.inject({ method: 'GET', url: '/v1/training/library/exercises?favorites=true', headers: headersA });
    expect(mine.json().exercises.map((card: { id: string; is_favorite: boolean }) => [card.id, card.is_favorite])).toEqual([[birdDog, true]]);
    const theirs = await server.inject({ method: 'GET', url: '/v1/training/library/exercises?favorites=true', headers: headersB });
    expect(theirs.json().exercises).toEqual([]);
    await server.inject({ method: 'DELETE', url: `/v1/training/library/favorites/${birdDog}`, headers: headersA });
    expect((await pool.query('select count(*)::int as n from public.training_exercise_favorites_v2')).rows[0].n).toBe(0);
  });

  it('keeps the existing exercise API contract valid for all 175 exercises', async () => {
    let total = 0;
    for (let page = 0; page < 5; page += 1) {
      const response = await server.inject({ method: 'GET', url: `/v1/training/exercises?scope=system&limit=100&page=${page}`, headers: headersA });
      expect(response.statusCode).toBe(200);
      total += response.json().exercises.length;
      if (!response.json().pagination.hasMore) break;
    }
    expect(total).toBe(175);
  });

  it('rolls back to the 110 earlier exercises and re-activates the new ones when applied again', async () => {
    await pool.query(await sqlFile(ROLLBACK));
    const afterRollback = await pool.query(`select count(*)::int as n from public.training_exercises_v2 where scope = 'system' and status = 'active'`);
    expect(afterRollback.rows[0].n).toBe(110);
    const column = await pool.query(`select 1 from information_schema.columns where table_name = 'training_exercises_v2' and column_name = 'goals'`);
    expect(column.rowCount).toBe(0);
    await pool.query(await sqlFile(LIBRARY));
    const again = await pool.query(`select count(*)::int as n from public.training_exercises_v2 where scope = 'system' and status = 'active'`);
    expect(again.rows[0].n).toBe(175);
  });
});
