import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const migrationUrl = new URL(
  '../../../supabase/migrations/20261203120000_add_run_activities.sql',
  import.meta.url,
);

async function migration() {
  return (await readFile(migrationUrl, 'utf8')).toLowerCase();
}

describe('run activities migration', () => {
  it('is additive and does not touch existing training tables', async () => {
    const sql = await migration();
    expect(sql).not.toMatch(/\bdrop\s+(table|column|constraint|policy)\b/);
    expect(sql).not.toMatch(/\btruncate\b/);
    expect(sql).not.toMatch(/\bdelete\s+from\b/);
    expect(sql).not.toMatch(/\balter\s+table\s+public\.training_/);
  });

  it('binds rows to their owner and enforces idempotency per source', async () => {
    const sql = await migration();
    expect(sql).toContain('create table public.run_activities');
    expect(sql).toContain('references auth.users(id) on delete cascade');
    expect(sql).toContain('unique (user_id, source, external_id)');
    expect(sql).toContain("source in ('apple_health', 'health_connect')");
    expect(sql).toContain('ended_at > started_at');
    expect(sql).toContain('duration_seconds > 0 and duration_seconds <= 172800');
  });

  it('allows clients only to read their own rows', async () => {
    const sql = await migration();
    expect(sql).toContain('alter table public.run_activities enable row level security');
    expect(sql).toContain('revoke all on table public.run_activities from anon, authenticated');
    expect(sql).toContain('grant select on table public.run_activities to authenticated');
    expect(sql).toContain('using ((select auth.uid()) = user_id)');
    expect(sql.match(/create policy/g)).toHaveLength(1);
    expect(sql).not.toMatch(/create policy[\s\S]{0,200}for (insert|update|delete|all)/);
  });
});

describe('run activities training session link migration', () => {
  const linkUrl = new URL(
    '../../../supabase/migrations/20261204120000_link_run_activities_to_training_sessions.sql',
    import.meta.url,
  );

  it('only adds a nullable link column and a partial unique index', async () => {
    const sql = (await readFile(linkUrl, 'utf8')).toLowerCase();
    expect(sql).not.toMatch(/\bdrop\s+(table|column|constraint|policy)\b/);
    expect(sql).not.toMatch(/\balter\s+table\s+public\.training_/);
    expect(sql).not.toMatch(/\b(update|delete\s+from|insert\s+into)\s+public\./);
    expect(sql).toContain('alter table public.run_activities');
    expect(sql).toContain('add column training_session_id');
    expect(sql).toContain('references public.training_sessions(id) on delete set null');
    expect(sql).toContain("attname = 'id'");
    expect(sql).toContain('create unique index run_activities_training_session_id_key');
    expect(sql).toContain('where training_session_id is not null');
  });
});

describe('run activities training V2 link migration', () => {
  const linkV2Url = new URL(
    '../../../supabase/migrations/20261218120000_link_run_activities_to_training_sessions_v2.sql',
    import.meta.url,
  );

  it('only adds a nullable V2 link column and a partial unique index', async () => {
    const sql = (await readFile(linkV2Url, 'utf8')).toLowerCase();
    expect(sql).not.toMatch(/\bdrop\s+(table|column|constraint|policy)\b/);
    expect(sql).not.toMatch(/\balter\s+table\s+public\.training_/);
    expect(sql).not.toMatch(/\b(update|delete\s+from|insert\s+into)\s+public\./);
    expect(sql).toMatch(/^begin;$/m);
    expect(sql).toMatch(/^commit;$/m);
    expect(sql).toContain('add column training_session_v2_id uuid');
    expect(sql).toContain('references public.training_sessions_v2(id) on delete set null');
    expect(sql).not.toMatch(/training_session_v2_id uuid\s+not null/);
    expect(sql).toContain('create unique index run_activities_training_session_v2_id_key');
    expect(sql).toContain('where training_session_v2_id is not null');
  });

  it('has a rollback that removes the V2 link first', async () => {
    const rollback = (await readFile(new URL('../../../docs/running/rollback_run_activities.sql', import.meta.url), 'utf8')).toLowerCase();
    expect(rollback.indexOf('training_session_v2_id')).toBeLessThan(rollback.indexOf('drop table if exists public.run_activities'));
    expect(rollback).not.toMatch(/drop table[^;]*training_sessions/);
  });
});
