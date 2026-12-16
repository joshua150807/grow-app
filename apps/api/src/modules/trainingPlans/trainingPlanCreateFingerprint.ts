import { createHash } from 'node:crypto';
import { createTrainingPlanInputSchema } from '@grow/shared';
import type { z } from 'zod';

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) {
    const ordered = value.every((item) => item && typeof item === 'object' && 'orderIndex' in item)
      ? [...value].sort((a, b) => a.orderIndex - b.orderIndex) : value;
    return ordered.map(canonical);
  }
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.entries(value).sort(([a], [b]) => a === b ? 0 : a < b ? -1 : 1).map(([key, item]) => [key, canonical(item)]),
  );
  return value;
}

export function fingerprintTrainingPlanCreate(input: z.input<typeof createTrainingPlanInputSchema>): string {
  const { idempotencyKey: _key, category, ...rest } = createTrainingPlanInputSchema.parse(input);
  // 'gym' is the default, so it stays out of the hash: a replay of a create sent before plan
  // categories existed keeps matching the same request.
  const body = category === 'gym' ? rest : { ...rest, category };
  return createHash('sha256').update('training-plan-create:v1\n').update(JSON.stringify(canonical(body))).digest('hex');
}

export class TrainingPlanCreateConflictError extends Error {
  constructor() {
    super('This create key was already used with different plan content.');
    this.name = 'TrainingPlanCreateConflictError';
  }
}
