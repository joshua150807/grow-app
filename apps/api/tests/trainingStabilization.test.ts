import { describe, expect, it, vi } from 'vitest';
import { createTrainingPlanRepository } from '../src/modules/trainingPlans/trainingPlanRepository.js';

describe('training stabilization B04 and B05', () => {
  it('projects the next strength unit relative to the cycle position, with wraparound', async () => {
    const query = vi.fn(async (_sql: string, _params?: unknown[]) => ({ rows: [] }));
    const repository = createTrainingPlanRepository({ query } as never);
    await repository.list('owner');
    const sql = query.mock.calls[0]![0];
    expect(sql).toMatch(/order by\s+case when unit.order_index >= coalesce\(cycle.next_order_index, 0\)/);
    expect(sql).toContain("and unit.unit_type='strength'");
  });

  it('lets the user edit their own copy of a Grow plan without touching the template', async () => {
    const query = vi.fn(async (sql: string, _params?: unknown[]) => {
      if (sql.includes('select plan.version')) return { rows: [{ version: 1, current_revision_id: 'revision' }] };
      if (sql.includes('select revision_number,source_template_revision_id')) {
        return { rows: [{ revision_number: 1, source_template_revision_id: 'template-revision' }] };
      }
      if (sql.includes('insert into public.training_plan_revisions_v2')) return { rows: [{ id: 'new-revision' }] };
      return { rows: [], rowCount: 0 };
    });
    const release = vi.fn();
    const repository = createTrainingPlanRepository({ connect: async () => ({ query, release }) } as never);
    const result = await repository.update('owner', 'plan', { expectedVersion: 1, name: 'changed', units: [] });

    expect(result).toEqual({ outcome: 'ok', planId: 'plan' });
    const revisionInsert = query.mock.calls.find(([sql]) => sql.includes('insert into public.training_plan_revisions_v2'));
    // New revision 2 of the user's copy, provenance kept.
    expect(revisionInsert?.[1]).toEqual(['plan', 'owner', 2, 'template-revision']);
    // Nothing is written to the Grow template tables.
    const writes = query.mock.calls.map(([sql]) => sql).filter((sql) => /insert into|update public/.test(sql));
    expect(writes.some((sql) => /training_template/.test(sql))).toBe(false);
    expect(writes.some((sql) => /update public\.training_plans_v2/.test(sql))).toBe(true);
    expect(release).toHaveBeenCalledOnce();
  });
});
