import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { createToolOrderRepository } from '../src/modules/toolOrder/toolOrderRepository.js';

const expectedDatabaseName = 'grow_api_integration_test';
const expectedPort = '55432';
const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const monday = '2026-08-10';
const integrationConfigured = Boolean(
  process.env.TEST_DATABASE_URL && process.env.ALLOW_INTEGRATION_DB_RESET === 'true',
);

function guardedUrl(): string {
  const value = process.env.TEST_DATABASE_URL;
  if (!value || process.env.ALLOW_INTEGRATION_DB_RESET !== 'true') {
    throw new Error('Guarded local integration database configuration is required.');
  }
  const url = new URL(value);
  const database = decodeURIComponent(url.pathname.slice(1));
  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new Error('Tool order integration tests require a PostgreSQL URL.');
  }
  if (url.hostname !== '127.0.0.1' || url.port !== expectedPort || database !== expectedDatabaseName) {
    throw new Error('Tool order integration tests only allow 127.0.0.1:55432/grow_api_integration_test.');
  }
  if (process.env.DATABASE_URL && process.env.DATABASE_URL === value) {
    throw new Error('TEST_DATABASE_URL must not equal DATABASE_URL.');
  }
  return value;
}

describe.skipIf(!integrationConfigured)('tool order PostgreSQL integration', () => {
  let pool: Pool;

  beforeAll(async () => {
    pool = new Pool({ connectionString: guardedUrl() });
    await pool.query(`
      drop table if exists public.habit_top_level_order, public.habit_collection_memberships,
        public.habit_collections, public.habit_completions, public.habits,
        public.affirmations, public.goals, public.todos cascade;
      drop table if exists auth.users cascade;
      create schema if not exists auth;
      do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
      do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
      do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
      create table auth.users (id uuid primary key);
      create or replace function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      create table public.todos (
        id uuid primary key default gen_random_uuid(),
        user_id uuid not null references auth.users(id) on delete cascade,
        completed boolean not null default false,
        due_at timestamptz,
        created_at timestamptz not null default now()
      );
      create table public.goals (
        id uuid primary key default gen_random_uuid(),
        user_id uuid not null references auth.users(id) on delete cascade,
        category text not null,
        completed boolean not null default false,
        created_at timestamptz not null default now()
      );
      create table public.affirmations (
        id uuid primary key default gen_random_uuid(),
        user_id uuid not null references auth.users(id) on delete cascade,
        created_at timestamptz not null default now()
      );
      create table public.habits (
        id uuid primary key default gen_random_uuid(),
        user_id uuid not null references auth.users(id) on delete cascade,
        name text not null,
        days integer[] not null,
        created_at timestamptz not null default now(),
        linked_tool_id text,
        linked_tool_title text,
        linked_tool_route text
      );
      create table public.habit_completions (
        habit_id uuid not null references public.habits(id) on delete cascade,
        user_id uuid not null references auth.users(id) on delete cascade,
        completed_date date not null,
        unique (habit_id, completed_date)
      );
      grant usage on schema auth, public to anon, authenticated, service_role;
      grant execute on function auth.uid() to anon, authenticated, service_role;
    `);

    for (const migrationPath of [
      '../../../supabase/migrations/20260721153000_harden_habit_integrity.sql',
      '../../../supabase/migrations/20260721190000_add_habit_collections.sql',
      '../../../supabase/migrations/20261206120000_add_tool_reordering_foundation.sql',
      '../../../supabase/migrations/20261206130000_add_tool_reorder_functions.sql',
      '../../../supabase/migrations/20261206140000_reset_sort_position_on_state_change.sql',
      '../../../supabase/migrations/20261206150000_add_habit_collection_reorder.sql',
    ]) {
      const migration = await readFile(new URL(migrationPath, import.meta.url), 'utf8');
      await pool.query(migration);
    }
  });

  beforeEach(async () => {
    await pool.query(`truncate public.habit_top_level_order, public.habit_collection_memberships,
      public.habit_collections, public.habit_completions, public.habits,
      public.affirmations, public.goals, public.todos, auth.users cascade`);
    await pool.query('insert into auth.users (id) values ($1), ($2)', [userA, userB]);
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await pool.query(`
        drop table if exists public.habit_top_level_order, public.habit_collection_memberships,
          public.habit_collections, public.habit_completions, public.habits,
          public.affirmations, public.goals, public.todos cascade;
        drop table if exists auth.users cascade;
        drop function if exists public.reorder_open_todos(uuid,uuid[]);
        drop function if exists public.reorder_open_goals(uuid,text,uuid[]);
        drop function if exists public.reorder_affirmations(uuid,uuid[]);
        drop function if exists public.reorder_habit_top_level_open_items(uuid,integer,date,jsonb);
        drop function if exists public.reorder_habit_collection_members(uuid,uuid,uuid[]);
        drop function if exists public.create_habit_collection(uuid,text,integer[],jsonb);
        drop function if exists public.update_habit_collection(uuid,uuid,integer,text,integer[],jsonb);
        drop function if exists public.delete_habit_collection(uuid,uuid,integer);
        drop function if exists public.enforce_habit_collection_days();
        drop function if exists public.set_habit_collection_updated_at();
        drop function if exists public.habit_days_are_valid(integer[]);
        drop function if exists public.reset_todo_sort_position_on_completion_change();
        drop function if exists public.reset_goal_sort_position_on_completion_or_category_change();
        drop function if exists auth.uid();
      `);
    } finally {
      await pool.end();
    }
  });

  async function insertSimple(
    table: 'todos' | 'goals' | 'affirmations',
    owner: string,
    values: { completed?: boolean; category?: string } = {},
  ): Promise<string> {
    if (table === 'todos') {
      const result = await pool.query(
        'insert into public.todos (user_id,completed) values ($1,$2) returning id',
        [owner, values.completed ?? false],
      );
      return String(result.rows[0].id);
    }
    if (table === 'goals') {
      const result = await pool.query(
        'insert into public.goals (user_id,category,completed) values ($1,$2,$3) returning id',
        [owner, values.category ?? 'monthly', values.completed ?? false],
      );
      return String(result.rows[0].id);
    }
    const result = await pool.query(
      'insert into public.affirmations (user_id) values ($1) returning id', [owner],
    );
    return String(result.rows[0].id);
  }

  async function habit(owner: string, name: string, days = [0]): Promise<string> {
    const result = await pool.query(
      'insert into public.habits (user_id,name,days) values ($1,$2,$3) returning id',
      [owner, name, days],
    );
    return String(result.rows[0].id);
  }

  async function positions(table: 'todos' | 'goals' | 'affirmations', owner = userA) {
    const result = await pool.query(
      `select id,sort_position from public.${table} where user_id=$1 order by id`, [owner],
    );
    return result.rows;
  }

  async function habitOrder() {
    const result = await pool.query(`
      select coalesce(habit_id,collection_id) id,position
      from public.habit_top_level_order
      where user_id=$1 and weekday=0 order by position`, [userA]);
    return result.rows;
  }

  async function seedHabitOrder(ids: string[]) {
    for (const [position, id] of ids.entries()) {
      await pool.query(`insert into public.habit_top_level_order
        (user_id,weekday,habit_id,position) values ($1,0,$2,$3)`, [userA, id, position]);
    }
  }

  it('atomically reorders only the complete owner-bound open todo set', async () => {
    const first = await insertSimple('todos', userA);
    const second = await insertSimple('todos', userA);
    const third = await insertSimple('todos', userA);
    const completed = await insertSimple('todos', userA, { completed: true });
    const foreign = await insertSimple('todos', userB);

    await pool.query('select public.reorder_open_todos($1,$2::uuid[])', [userA, [third, first, second]]);
    const ordered = await pool.query(
      'select id,sort_position from public.todos where user_id=$1 order by sort_position nulls last', [userA],
    );
    expect(ordered.rows).toEqual([
      { id: third, sort_position: 0 }, { id: first, sort_position: 1 },
      { id: second, sort_position: 2 }, { id: completed, sort_position: null },
    ]);

    const snapshot = await positions('todos');
    for (const invalid of [[third, first], [third, first, foreign], [third, first, second, randomUUID()]]) {
      await expect(pool.query('select public.reorder_open_todos($1,$2::uuid[])', [userA, invalid]))
        .rejects.toMatchObject({ code: 'P0001', message: expect.stringContaining('REORDER_SCOPE_CHANGED') });
      expect(await positions('todos')).toEqual(snapshot);
    }
  });

  it('atomically scopes goals by owner and category and excludes completed goals', async () => {
    const monthlyA = await insertSimple('goals', userA, { category: 'monthly' });
    const monthlyB = await insertSimple('goals', userA, { category: 'monthly' });
    const completed = await insertSimple('goals', userA, { category: 'monthly', completed: true });
    const yearly = await insertSimple('goals', userA, { category: 'yearly' });
    const foreign = await insertSimple('goals', userB, { category: 'monthly' });
    await pool.query('update public.goals set sort_position=4 where id=$1', [yearly]);

    await pool.query('select public.reorder_open_goals($1,$2,$3::uuid[])', [userA, 'monthly', [monthlyB, monthlyA]]);
    expect((await pool.query(
      'select id,sort_position from public.goals where user_id=$1 and category=$2 order by sort_position nulls last',
      [userA, 'monthly'],
    )).rows).toEqual([
      { id: monthlyB, sort_position: 0 }, { id: monthlyA, sort_position: 1 },
      { id: completed, sort_position: null },
    ]);
    expect((await pool.query('select sort_position from public.goals where id=$1', [yearly])).rows[0].sort_position).toBe(4);

    const snapshot = await positions('goals');
    for (const invalid of [[monthlyA], [monthlyA, foreign]]) {
      await expect(pool.query(
        'select public.reorder_open_goals($1,$2,$3::uuid[])', [userA, 'monthly', invalid],
      )).rejects.toMatchObject({ code: 'P0001' });
      expect(await positions('goals')).toEqual(snapshot);
    }
  });

  it('atomically reorders the complete affirmation set and rejects foreign or missing ids', async () => {
    const first = await insertSimple('affirmations', userA);
    const second = await insertSimple('affirmations', userA);
    const foreign = await insertSimple('affirmations', userB);
    await pool.query('select public.reorder_affirmations($1,$2::uuid[])', [userA, [second, first]]);
    expect((await pool.query(
      'select id,sort_position from public.affirmations where user_id=$1 order by sort_position', [userA],
    )).rows).toEqual([{ id: second, sort_position: 0 }, { id: first, sort_position: 1 }]);

    const snapshot = await positions('affirmations');
    for (const invalid of [[first], [first, foreign]]) {
      await expect(pool.query('select public.reorder_affirmations($1,$2::uuid[])', [userA, invalid]))
        .rejects.toMatchObject({ code: 'P0001' });
      expect(await positions('affirmations')).toEqual(snapshot);
    }
  });

  it('weaves D,A,C through A,B(completed),C,D while preserving B at slot one', async () => {
    const a = await habit(userA, 'A');
    const b = await habit(userA, 'B');
    const c = await habit(userA, 'C');
    const d = await habit(userA, 'D');
    await pool.query(
      'insert into public.habit_completions (habit_id,user_id,completed_date) values ($1,$2,$3)',
      [b, userA, monday],
    );
    await seedHabitOrder([a, b, c, d]);

    await pool.query(
      'select public.reorder_habit_top_level_open_items($1,0,$2,$3::jsonb)',
      [userA, monday, JSON.stringify([d, a, c].map((id) => ({ type: 'habit', id })))],
    );
    expect(await habitOrder()).toEqual([
      { id: d, position: 0 }, { id: b, position: 1 },
      { id: a, position: 2 }, { id: c, position: 3 },
    ]);
  });

  it('preserves multiple completed slots while replacing only the remaining open slots', async () => {
    const a = await habit(userA, 'A');
    const b = await habit(userA, 'B');
    const c = await habit(userA, 'C');
    const d = await habit(userA, 'D');
    await pool.query(`insert into public.habit_completions (habit_id,user_id,completed_date)
      values ($1,$3,$4),($2,$3,$4)`, [a, d, userA, monday]);
    await seedHabitOrder([a, b, c, d]);

    await pool.query(
      'select public.reorder_habit_top_level_open_items($1,0,$2,$3::jsonb)',
      [userA, monday, JSON.stringify([c, b].map((id) => ({ type: 'habit', id })))],
    );
    expect(await habitOrder()).toEqual([
      { id: a, position: 0 }, { id: c, position: 1 },
      { id: b, position: 2 }, { id: d, position: 3 },
    ]);
  });

  it('uses only the exact local date and rejects a weekday/date mismatch', async () => {
    const a = await habit(userA, 'A');
    const b = await habit(userA, 'B');
    await pool.query(
      `insert into public.habit_completions (habit_id,user_id,completed_date) values ($1,$2,'2026-08-09')`,
      [b, userA],
    );
    await seedHabitOrder([a, b]);

    await expect(pool.query(
      'select public.reorder_habit_top_level_open_items($1,0,$2,$3::jsonb)',
      [userA, monday, JSON.stringify([{ type: 'habit', id: a }])],
    )).rejects.toMatchObject({ code: 'P0001' });
    expect(await habitOrder()).toEqual([{ id: a, position: 0 }, { id: b, position: 1 }]);
    await pool.query(
      'select public.reorder_habit_top_level_open_items($1,0,$2,$3::jsonb)',
      [userA, monday, JSON.stringify([b, a].map((id) => ({ type: 'habit', id })))],
    );
    await expect(pool.query(
      `select public.reorder_habit_top_level_open_items($1,0,'2026-08-11',$2::jsonb)`,
      [userA, JSON.stringify([b, a].map((id) => ({ type: 'habit', id })))],
    )).rejects.toMatchObject({ code: '22023' });
  });

  it('treats an active matching collection as top-level and its member as non-free', async () => {
    const member = await habit(userA, 'Member');
    const collection = String((await pool.query(
      `insert into public.habit_collections (user_id,name,days) values ($1,'Collection','{0}') returning id`,
      [userA],
    )).rows[0].id);
    await pool.query(`insert into public.habit_collection_memberships
      (user_id,collection_id,habit_id,fallback_days,position) values ($1,$2,$3,'{0}',0)`,
    [userA, collection, member]);

    await pool.query(
      'select public.reorder_habit_top_level_open_items($1,0,$2,$3::jsonb)',
      [userA, monday, JSON.stringify([{ type: 'collection', id: collection }])],
    );
    expect(await habitOrder()).toEqual([{ id: collection, position: 0 }]);
    await expect(pool.query(
      'select public.reorder_habit_top_level_open_items($1,0,$2,$3::jsonb)',
      [userA, monday, JSON.stringify([{ type: 'habit', id: member }])],
    )).rejects.toMatchObject({ code: 'P0001' });
  });

  it('does not let a soft-deleted collection displace its habit from the free candidate set', async () => {
    const member = await habit(userA, 'Member');
    const collection = String((await pool.query(
      `insert into public.habit_collections (user_id,name,days,deleted_at)
       values ($1,'Deleted','{0}',now()) returning id`, [userA],
    )).rows[0].id);
    await pool.query(`insert into public.habit_collection_memberships
      (user_id,collection_id,habit_id,fallback_days,position) values ($1,$2,$3,'{0}',0)`,
    [userA, collection, member]);

    await pool.query(
      'select public.reorder_habit_top_level_open_items($1,0,$2,$3::jsonb)',
      [userA, monday, JSON.stringify([{ type: 'habit', id: member }])],
    );
    expect(await habitOrder()).toEqual([{ id: member, position: 0 }]);
  });

  it('atomically reorders one owner collection and leaves another collection independent', async () => {
    const [a, b, c] = await Promise.all([
      habit(userA, 'A'), habit(userA, 'B'), habit(userA, 'C'),
    ]);
    const collectionA = String((await pool.query(
      `insert into public.habit_collections (user_id,name,days) values ($1,'A','{0}') returning id`, [userA],
    )).rows[0].id);
    const collectionB = String((await pool.query(
      `insert into public.habit_collections (user_id,name,days) values ($1,'B','{0}') returning id`, [userA],
    )).rows[0].id);
    await pool.query(`insert into public.habit_collection_memberships
      (user_id,collection_id,habit_id,fallback_days,position) values
      ($1,$2,$3,'{0}',0),($1,$2,$4,'{0}',1),($1,$5,$6,'{0}',0)`,
    [userA, collectionA, a, b, collectionB, c]);

    await pool.query('select public.reorder_habit_collection_members($1,$2,$3::uuid[])',
      [userA, collectionA, [b, a]]);
    const rows = (await pool.query(`select collection_id,habit_id,position
      from public.habit_collection_memberships where user_id=$1 order by collection_id,position`, [userA])).rows;
    expect(rows.filter(row => row.collection_id === collectionA).map(row => row.habit_id)).toEqual([b, a]);
    expect(rows.filter(row => row.collection_id === collectionB).map(row => row.habit_id)).toEqual([c]);
  });

  it('rejects missing, duplicate, foreign-owner and soft-deleted collection scopes without writes', async () => {
    const [a, b, foreign] = await Promise.all([
      habit(userA, 'A'), habit(userA, 'B'), habit(userB, 'Foreign'),
    ]);
    const collection = String((await pool.query(
      `insert into public.habit_collections (user_id,name,days) values ($1,'A','{0}') returning id`, [userA],
    )).rows[0].id);
    await pool.query(`insert into public.habit_collection_memberships
      (user_id,collection_id,habit_id,fallback_days,position) values
      ($1,$2,$3,'{0}',0),($1,$2,$4,'{0}',1)`, [userA, collection, a, b]);

    for (const ids of [[a], [a, a], [a, foreign]]) {
      await expect(pool.query('select public.reorder_habit_collection_members($1,$2,$3::uuid[])',
        [userA, collection, ids])).rejects.toMatchObject({ code: ids[0] === ids[1] ? '22023' : 'P0001' });
    }
    await expect(pool.query('select public.reorder_habit_collection_members($1,$2,$3::uuid[])',
      [userB, collection, [a, b]])).rejects.toMatchObject({ code: 'P0001' });
    await pool.query('update public.habit_collections set deleted_at=now() where id=$1', [collection]);
    await expect(pool.query('select public.reorder_habit_collection_members($1,$2,$3::uuid[])',
      [userA, collection, [a, b]])).rejects.toMatchObject({ code: 'P0001' });
  });

  it('runs every repository call directly against Postgres, including jsonb habit items', async () => {
    const repository = createToolOrderRepository(pool);
    const sortPosition = async (table: 'todos' | 'goals' | 'affirmations', id: string) =>
      (await positions(table)).find((row) => row.id === id)?.sort_position;

    const [todoA, todoB] = [await insertSimple('todos', userA), await insertSimple('todos', userA)];
    await repository.reorderTodos(userA, [todoB, todoA]);
    expect([await sortPosition('todos', todoB), await sortPosition('todos', todoA)]).toEqual([0, 1]);

    const [goalA, goalB] = [await insertSimple('goals', userA), await insertSimple('goals', userA)];
    await repository.reorderGoals(userA, 'monthly', [goalB, goalA]);
    expect([await sortPosition('goals', goalB), await sortPosition('goals', goalA)]).toEqual([0, 1]);

    const [affA, affB] = [await insertSimple('affirmations', userA), await insertSimple('affirmations', userA)];
    await repository.reorderAffirmations(userA, [affB, affA]);
    expect([await sortPosition('affirmations', affB), await sortPosition('affirmations', affA)]).toEqual([0, 1]);

    const [habitA, habitB] = [await habit(userA, 'A'), await habit(userA, 'B')];
    await repository.reorderHabits(userA, 0, {
      local_date: monday,
      ordered_items: [{ type: 'habit', id: habitB }, { type: 'habit', id: habitA }],
    });
    expect(await habitOrder()).toEqual([{ id: habitB, position: 0 }, { id: habitA, position: 1 }]);
    expect(await repository.getHabitOrder(userA, 0)).toEqual([
      { item_type: 'habit', item_id: habitB, position: 0 },
      { item_type: 'habit', item_id: habitA, position: 1 },
    ]);
    expect(await repository.getHabitOrder(userB, 0)).toEqual([]);

    const collection = String((await pool.query(
      `insert into public.habit_collections (user_id,name,days) values ($1,'C','{1}') returning id`, [userA],
    )).rows[0].id);
    const [memberA, memberB] = [await habit(userA, 'MA', [1]), await habit(userA, 'MB', [1])];
    await pool.query(`insert into public.habit_collection_memberships
      (user_id,collection_id,habit_id,fallback_days,position) values
      ($1,$2,$3,'{1}',0),($1,$2,$4,'{1}',1)`, [userA, collection, memberA, memberB]);
    await repository.reorderHabitCollection(userA, collection, [memberB, memberA]);
    const members = (await pool.query(`select habit_id from public.habit_collection_memberships
      where collection_id=$1 order by position`, [collection])).rows.map((row) => row.habit_id);
    expect(members).toEqual([memberB, memberA]);

    await expect(repository.reorderTodos(userA, [todoA]))
      .rejects.toMatchObject({ code: 'P0001', message: 'REORDER_SCOPE_CHANGED' });
  });

  it('keeps reorder RPC execution service-only, including PUBLIC', async () => {
    for (const signature of [
      'public.reorder_open_todos(uuid,uuid[])',
      'public.reorder_open_goals(uuid,text,uuid[])',
      'public.reorder_affirmations(uuid,uuid[])',
      'public.reorder_habit_top_level_open_items(uuid,integer,date,jsonb)',
      'public.reorder_habit_collection_members(uuid,uuid,uuid[])',
    ]) {
      const result = await pool.query(`
        select
          not exists (
            select 1 from pg_proc p
            cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
            where p.oid = $1::regprocedure
              and acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
          ) as public_revoked,
          has_function_privilege('anon',$1::text,'EXECUTE') as anon,
          has_function_privilege('authenticated',$1::text,'EXECUTE') as authenticated,
          has_function_privilege('service_role',$1::text,'EXECUTE') as service
      `, [signature]);
      expect(result.rows[0]).toEqual({
        public_revoked: true, anon: false, authenticated: false, service: true,
      });
    }
  });

  describe('cross-version sort_position reset trigger (Block 3.5)', () => {
    it('todos: resets sort_position to NULL when an open todo is completed', async () => {
      const id = await insertSimple('todos', userA);
      await pool.query('update public.todos set sort_position=3 where id=$1', [id]);
      await pool.query('update public.todos set completed=true where id=$1', [id]);
      expect((await positions('todos')).find((row) => row.id === id).sort_position).toBeNull();
    });

    it('todos: resets sort_position to NULL when a completed todo is reactivated', async () => {
      const id = await insertSimple('todos', userA, { completed: true });
      await pool.query('update public.todos set sort_position=7 where id=$1', [id]);
      await pool.query('update public.todos set completed=false where id=$1', [id]);
      expect((await positions('todos')).find((row) => row.id === id).sort_position).toBeNull();
    });

    it('todos: reactivating onto a position now held by another open todo does not violate the unique index', async () => {
      const completed = await insertSimple('todos', userA, { completed: true });
      await pool.query('update public.todos set sort_position=2 where id=$1', [completed]);
      const open = await insertSimple('todos', userA);
      await pool.query('update public.todos set sort_position=2 where id=$1', [open]);

      await expect(
        pool.query('update public.todos set completed=false where id=$1', [completed]),
      ).resolves.toBeDefined();
      expect((await positions('todos')).find((row) => row.id === completed).sort_position).toBeNull();
      expect((await positions('todos')).find((row) => row.id === open).sort_position).toBe(2);
    });

    it('todos: a NULL/false completed rewrite within the open state does not reset sort_position', async () => {
      await pool.query('alter table public.todos alter column completed drop not null');
      try {
        const inserted = await pool.query(
          'insert into public.todos (user_id,completed) values ($1,null) returning id', [userA],
        );
        const id = String(inserted.rows[0].id);
        await pool.query('update public.todos set sort_position=5 where id=$1', [id]);
        await pool.query('update public.todos set completed=false where id=$1', [id]);
        expect((await positions('todos')).find((row) => row.id === id).sort_position).toBe(5);
      } finally {
        await pool.query('update public.todos set completed=false where completed is null');
        await pool.query('alter table public.todos alter column completed set not null');
      }
    });

    it('todos: an unrelated column update does not reset sort_position', async () => {
      const id = await insertSimple('todos', userA);
      await pool.query('update public.todos set sort_position=1 where id=$1', [id]);
      await pool.query('update public.todos set due_at=now() where id=$1', [id]);
      expect((await positions('todos')).find((row) => row.id === id).sort_position).toBe(1);
    });

    it('goals: resets sort_position to NULL when an open goal is completed', async () => {
      const id = await insertSimple('goals', userA, { category: 'monthly' });
      await pool.query('update public.goals set sort_position=4 where id=$1', [id]);
      await pool.query('update public.goals set completed=true where id=$1', [id]);
      expect((await positions('goals')).find((row) => row.id === id).sort_position).toBeNull();
    });

    it('goals: resets sort_position to NULL when a completed goal is reactivated', async () => {
      const id = await insertSimple('goals', userA, { category: 'monthly', completed: true });
      await pool.query('update public.goals set sort_position=9 where id=$1', [id]);
      await pool.query('update public.goals set completed=false where id=$1', [id]);
      expect((await positions('goals')).find((row) => row.id === id).sort_position).toBeNull();
    });

    it('goals: resets sort_position to NULL when category changes', async () => {
      const id = await insertSimple('goals', userA, { category: 'monthly' });
      await pool.query('update public.goals set sort_position=2 where id=$1', [id]);
      await pool.query("update public.goals set category='yearly' where id=$1", [id]);
      expect((await positions('goals')).find((row) => row.id === id).sort_position).toBeNull();
    });

    it('goals: a category change onto a position already held in the new category does not violate the unique index', async () => {
      const moving = await insertSimple('goals', userA, { category: 'monthly' });
      await pool.query('update public.goals set sort_position=1 where id=$1', [moving]);
      const occupying = await insertSimple('goals', userA, { category: 'yearly' });
      await pool.query('update public.goals set sort_position=1 where id=$1', [occupying]);

      await expect(
        pool.query("update public.goals set category='yearly' where id=$1", [moving]),
      ).resolves.toBeDefined();
      expect((await positions('goals')).find((row) => row.id === moving).sort_position).toBeNull();
      expect((await positions('goals')).find((row) => row.id === occupying).sort_position).toBe(1);
    });

    it('goals: resets sort_position when completion and category change in the same update', async () => {
      const id = await insertSimple('goals', userA, { category: 'monthly' });
      await pool.query('update public.goals set sort_position=6 where id=$1', [id]);
      await pool.query(
        "update public.goals set completed=true, category='lifetime' where id=$1", [id],
      );
      expect((await positions('goals')).find((row) => row.id === id).sort_position).toBeNull();
    });

    it('goals: rewriting completed/category to their existing values does not reset sort_position', async () => {
      const id = await insertSimple('goals', userA, { category: 'monthly' });
      await pool.query('update public.goals set sort_position=3 where id=$1', [id]);
      await pool.query(
        'update public.goals set completed=completed, category=category where id=$1', [id],
      );
      expect((await positions('goals')).find((row) => row.id === id).sort_position).toBe(3);
    });
  });
});
