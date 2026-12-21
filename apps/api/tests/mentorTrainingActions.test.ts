import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../src/errors/appError.js';
import { createTrainingActions, type MentorTrainingServices } from '../src/modules/mentor/tools/trainingActions.js';
import { createMentorActionRegistry } from '../src/modules/mentor/actions/mentorActionRegistry.js';

const USER = '11111111-1111-4111-8111-111111111111';
const PLAN = '22222222-2222-4222-8222-222222222222';
const SESSION = '33333333-3333-4333-8333-333333333333';
const EXERCISE = '44444444-4444-4444-8444-444444444444';
const TEMPLATE = '55555555-5555-4555-8555-555555555555';

const SQUAT = '88888888-8888-4888-8888-888888888888';
const BENCH = '99999999-9999-4999-8999-999999999999';
const ROW = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const REVISION = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CATALOG: Record<string, string> = { [SQUAT]: 'Kniebeuge', [BENCH]: 'Bankdrücken', [ROW]: 'Rudern', [EXERCISE]: 'Bulgarian Split Squat links' };

const notFound = () => new AppError(404, 'NOT_FOUND', 'not found');

function targetSet(key: string, reps = 8) {
  return {
    id: `id-${key}`, logicalTargetSetKey: key, orderIndex: 0, setType: 'work', targetWeightKg: 60,
    targetReps: { minimum: reps, maximum: reps }, targetRir: 2, plannedRestSeconds: 120, importedFromLegacyPlan: false,
  };
}

function planRevision() {
  return {
    id: REVISION,
    revisionNumber: 3,
    createdAt: '2026-11-01T10:00:00.000Z',
    sourceTemplateRevisionId: null,
    units: [
      {
        id: 'unit-1', logicalUnitKey: 'c1000000-0000-4000-8000-000000000001', name: 'Push', unitType: 'strength', orderIndex: 0,
        exercises: [{ id: 'te-1', logicalTargetExerciseKey: 'c2000000-0000-4000-8000-000000000001', exerciseId: BENCH, orderIndex: 0, note: null, targetSets: [targetSet('c3000000-0000-4000-8000-000000000001')] }],
      },
      {
        id: 'unit-2', logicalUnitKey: 'c1000000-0000-4000-8000-000000000002', name: 'Beine', unitType: 'strength', orderIndex: 1,
        exercises: [{ id: 'te-2', logicalTargetExerciseKey: 'c2000000-0000-4000-8000-000000000002', exerciseId: SQUAT, orderIndex: 0, note: 'Tief', targetSets: [targetSet('c3000000-0000-4000-8000-000000000002', 5)] }],
      },
    ],
  };
}

function fakeServices() {
  const plans = [
    {
      id: PLAN, name: 'Push Pull Legs', status: 'active', version: 4, weeklyGoal: 3, activatedAt: '2026-11-01T10:00:00.000Z', sourceTemplateId: null,
      category: 'gym', currentRevisionId: REVISION, nextUnit: { id: 'unit-2', logicalUnitKey: 'c1000000-0000-4000-8000-000000000002', orderIndex: 1 }, revision: planRevision(),
    },
    { id: '66666666-6666-4666-8666-666666666666', name: 'Alter Plan', status: 'archived', version: 2, weeklyGoal: null, activatedAt: null, sourceTemplateId: TEMPLATE },
  ];
  const services = {
    plans: {
      list: vi.fn(async () => plans),
      get: vi.fn(async (_user: unknown, id: unknown) => {
        const plan = plans.find((item) => item.id === id);
        if (!plan) throw notFound();
        return plan;
      }),
      updateWeeklyGoal: vi.fn(async () => plans[0]),
      create: vi.fn(async (_user: unknown, _body: unknown) => ({ id: 'created-plan' })),
      update: vi.fn(async (_user: unknown, _id: unknown, _body: unknown) => plans[0]),
    },
    exercises: {
      list: vi.fn(async () => ({
        exercises: [{ id: SQUAT, name: 'Kniebeuge', category: 'strength', mainMuscle: 'quadriceps', equipment: ['barbell'], scope: 'system' }],
        pagination: { page: 0, limit: 30, hasMore: false },
      })),
      lookup: vi.fn(async (_user: unknown, query: { ids: string[] }) => ({
        exercises: query.ids.filter((id) => CATALOG[id]).map((id) => ({ id, name: CATALOG[id] })),
      })),
    },
    sessions: {
      listHistory: vi.fn(async () => ({
        sessions: [{
          id: SESSION, planName: 'Push Pull Legs', unitName: 'Beine', unitType: 'strength', status: 'completed',
          startedAt: '2026-12-01T17:00:00.000Z', endedAt: '2026-12-01T18:05:00.000Z', pausedDurationSeconds: 300,
          createdAt: '2026-12-01T18:05:00.000Z',
        }, {
          id: '77777777-7777-4777-8777-777777777777', planName: 'Alt', unitName: 'Ganzkörper', unitType: 'strength', status: 'completed',
          startedAt: null, endedAt: null, pausedDurationSeconds: 0, createdAt: '2026-03-10T10:00:00.000Z',
        }],
        pagination: { page: 0, limit: 10, hasMore: false },
      })),
      getHistory: vi.fn(async (_user: unknown, params: { sessionId: string }) => {
        if (params.sessionId !== SESSION) throw notFound();
        return {
          session: {
            id: SESSION, planName: 'Push Pull Legs', unitName: 'Beine', status: 'completed',
            startedAt: '2026-12-01T17:00:00.000Z', endedAt: '2026-12-01T18:00:00.000Z', pausedDurationSeconds: 0,
            createdAt: '2026-12-01T18:00:00.000Z',
            exercises: [{
              id: 'x', exerciseId: EXERCISE, exerciseName: 'Bulgarian Split Squat links', exerciseMainMuscle: 'quadriceps',
              note: 'Linkes Knie zwickt leicht. '.repeat(30), orderIndex: 0, logicalTargetExerciseKey: null,
              sets: [{ id: 's', setType: 'working', weightKg: 20, reps: 8, rir: 2, note: null, version: 1, clientSetId: 'c', logicalTargetSetKey: null, orderIndex: 0, completedAt: '2026-12-01T17:10:00.000Z', actualRestSeconds: null }],
            }],
          },
        };
      }),
      getStats: vi.fn(async () => ({ totalSessions: 52, totalDurationSeconds: 7200, totalVolumeKg: 12345 })),
    },
    analytics: {
      records: vi.fn(async () => ({
        exercises: [{ exerciseId: EXERCISE, name: 'Kniebeuge', loadType: 'total_weight', sessionCount: 12,
          records: [{ metric: 'load', value: 100, weightKg: 100, sessionId: SESSION, date: '2026-11-20T10:00:00.000Z', sessionName: 'Beine', ties: 0 }] }],
        pagination: { page: 0, limit: 50, hasMore: false, total: 1 },
      })),
      progress: vi.fn(async (_user: unknown, query: { period: string; timeZone: string }) => ({
        period: query.period, timeZone: query.timeZone, from: '2026-11-05', through: '2026-12-04',
        completedSessions: 9, activeDays: 9, measuredSessions: 8, unmeasuredSessions: 1, durationSeconds: 30000, volumeKg: 40000,
        weeks: [{ date: '2026-11-30', sessions: 3, activeDays: 3, measuredSessions: 3, durationSeconds: 10000, volumeKg: 15000 }], months: [],
      })),
      exercise: vi.fn(async () => ({
        exercise: { exerciseId: EXERCISE, name: 'Bulgarian Split Squat links', loadType: 'per_side', records: [], sessionCount: 2 },
        points: [{ sessionId: SESSION, date: '2026-12-01T17:00:00.000Z', sessionName: 'Beine', loads: [{ weightKg: 20, reps: 8, volumeKg: 160 }], volumeKg: 160, bestSetVolumeKg: 160 }],
        pagination: { page: 0, limit: 50, hasMore: false, total: 1 }, period: '90', timeZone: 'Europe/Berlin',
      })),
    },
    templates: {
      list: vi.fn(async () => [{
        template: { id: TEMPLATE, name: 'Grow Kraft 3x', description: 'Drei Ganzkörper-Einheiten', status: 'active' },
        userPlan: { isActive: false, isSaved: true, userPlanId: null },
      }]),
      get: vi.fn(async (_user: unknown, params: { templateId: string }) => {
        if (params.templateId !== TEMPLATE) throw notFound();
        return { template: { id: TEMPLATE, name: 'Grow Kraft 3x' }, userPlan: { isActive: false, isSaved: true, userPlanId: null as string | null } };
      }),
      activate: vi.fn(async () => ({ userPlan: { isActive: true, isSaved: true, userPlanId: 'new-plan' } })),
    },
  };
  return services;
}

function setup() {
  const services = fakeServices();
  const registry = createMentorActionRegistry(createTrainingActions(
    () => services as unknown as MentorTrainingServices,
    { timeZone: 'Europe/Berlin', now: () => new Date('2026-12-05T10:00:00Z') },
  ));
  const action = (type: string) => {
    const definition = registry.get(type)!;
    return {
      definition,
      parse: (input: unknown) => definition.inputSchema.parse(input),
      run: async (input: unknown) => definition.execute(USER, definition.inputSchema.parse(input)),
      summarize: async (input: unknown) => definition.summarize(definition.inputSchema.parse(input), USER),
    };
  };
  return { services, registry, action };
}

describe('mentor training actions', () => {
  it('registers read and write tools, without session logging or deletes', () => {
    const { registry } = setup();
    expect(registry.list().map((definition) => `${definition.kind}:${definition.type}`)).toEqual([
      'read:training.overview', 'read:training.history', 'read:training.session_detail', 'read:training.records',
      'read:training.progress', 'read:training.exercise_progress', 'read:training.templates',
      'write:training_template.activate',
      'read:training.plan_detail', 'read:training.exercises', 'write:training_plan.create', 'write:training_plan.update',
      'write:training_plan.set_weekly_goal',
    ]);
  });

  it('summarizes plans and totals for the authenticated user', async () => {
    const { action, services } = setup();
    const { data } = await action('training.overview').run({}) as { data: any };
    expect(services.plans.list).toHaveBeenCalledWith(expect.objectContaining({ id: USER }));
    expect(data.plans[0]).toEqual({
      id: PLAN, name: 'Push Pull Legs', status: 'active', category: 'gym', weekly_goal: 3,
      activated_at: '2026-11-01T10:00:00.000Z', from_grow_template: false,
    });
    expect(data.plans[1].from_grow_template).toBe(true);
    expect(data.totals).toEqual({ sessions: 52, training_minutes: 120, volume_kg: 12345 });
  });

  it('lists history with real durations and never estimates missing timing', async () => {
    const { action } = setup();
    const { data } = await action('training.history').run({ limit: 5 }) as { data: any };
    expect(data.sessions.map((session: any) => session.duration_minutes)).toEqual([60, null]);
    expect(data.sessions[1].date).toBe('2026-03-10T10:00:00.000Z');
    expect(() => action('training.history').parse({ limit: 31 })).toThrow();
  });

  it('reads one session with sets and clipped notes, and hides foreign or missing sessions', async () => {
    const { action } = setup();
    const { data } = await action('training.session_detail').run({ session_id: SESSION }) as { data: any };
    const exercise = data.exercises[0];
    expect(exercise).toMatchObject({ exercise_id: EXERCISE, name: 'Bulgarian Split Squat links', main_muscle: 'quadriceps' });
    expect(exercise.note.length).toBeLessThanOrEqual(301);
    expect(exercise.note.startsWith('Linkes Knie zwickt leicht.')).toBe(true);
    expect(exercise.sets).toEqual([{ type: 'working', weight_kg: 20, reps: 8, rir: 2, note: null }]);
    await expect(action('training.session_detail').run({ session_id: PLAN }))
      .rejects.toMatchObject({ code: 'MENTOR_ACTION_TARGET_NOT_FOUND' });
    expect(() => action('training.session_detail').parse({ session_id: 'nope' })).toThrow();
  });

  it('reads records, progress in the user time zone and per-exercise progress', async () => {
    const { action, services } = setup();
    const records = await action('training.records').run({ search: 'knie' }) as { data: any };
    expect(services.analytics.records).toHaveBeenCalledWith(expect.objectContaining({ id: USER }), { search: 'knie', page: 0 });
    expect(records.data.exercises[0].records[0]).toEqual({ metric: 'load', value: 100, weight_kg: 100, date: '2026-11-20T10:00:00.000Z' });

    const progress = await action('training.progress').run({ period: '30' }) as { data: any };
    expect(services.analytics.progress).toHaveBeenCalledWith(expect.anything(), { period: '30', timeZone: 'Europe/Berlin' });
    expect(progress.data).toMatchObject({ completed_sessions: 9, training_minutes: 500, weeks: [{ week_start: '2026-11-30', sessions: 3, volume_kg: 15000 }] });

    const exercise = await action('training.exercise_progress').run({ exercise_id: EXERCISE, period: '90' }) as { data: any };
    expect(services.analytics.exercise).toHaveBeenCalledWith(
      expect.objectContaining({ id: USER }), { exerciseId: EXERCISE }, { period: '90', timeZone: 'Europe/Berlin', page: 0 },
    );
    expect(exercise.data).toMatchObject({
      exercise: { name: 'Bulgarian Split Squat links', load_type: 'per_side' },
      sessions: [{ loads: [{ weight_kg: 20, reps: 8 }], volume_kg: 160 }],
    });
    expect(() => action('training.progress').parse({ period: '14' })).toThrow();
  });

  it('lists Grow templates with the user state', async () => {
    const { action } = setup();
    const { data } = await action('training.templates').run({}) as { data: any };
    expect(data.templates).toEqual([{ id: TEMPLATE, name: 'Grow Kraft 3x', description: 'Drei Ganzkörper-Einheiten', is_active: false, is_saved: true }]);
  });

  it('proposes activating a template and names the plan that gets archived', async () => {
    const { action, services } = setup();
    expect(await action('training_template.activate').summarize({ template_id: TEMPLATE }))
      .toBe('Grow-Vorlage „Grow Kraft 3x“ als aktiven Trainingsplan starten (dein Plan „Push Pull Legs“ wird archiviert)');
    await expect(action('training_template.activate').summarize({ template_id: PLAN }))
      .rejects.toMatchObject({ code: 'MENTOR_ACTION_TARGET_NOT_FOUND' });

    services.templates.get.mockResolvedValueOnce({ template: { id: TEMPLATE, name: 'Grow Kraft 3x' }, userPlan: { isActive: true, isSaved: true, userPlanId: 'p' } });
    await expect(action('training_template.activate').summarize({ template_id: TEMPLATE }))
      .rejects.toMatchObject({ code: 'MENTOR_ACTION_CONFLICT' });

    expect(services.templates.activate).not.toHaveBeenCalled();
    const result = await action('training_template.activate').run({ template_id: TEMPLATE });
    expect(services.templates.activate).toHaveBeenCalledWith(expect.objectContaining({ id: USER }), { templateId: TEMPLATE });
    expect(result.resultRef).toEqual({ template_id: TEMPLATE, plan_id: 'new-plan' });
  });

  it('sets the weekly goal with the current plan version and Training V2 limits', async () => {
    const { action, services } = setup();
    expect(await action('training_plan.set_weekly_goal').summarize({ plan_id: PLAN, weekly_goal: 4 }))
      .toBe('Wochenziel von „Push Pull Legs“ auf 4 Einheiten pro Woche setzen');
    expect(await action('training_plan.set_weekly_goal').summarize({ plan_id: PLAN, weekly_goal: 1 }))
      .toBe('Wochenziel von „Push Pull Legs“ auf 1 Einheit pro Woche setzen');
    await action('training_plan.set_weekly_goal').run({ plan_id: PLAN, weekly_goal: 4 });
    expect(services.plans.updateWeeklyGoal).toHaveBeenCalledWith(
      expect.objectContaining({ id: USER }), PLAN, { expectedVersion: 4, weeklyGoal: 4 },
    );
    expect(() => action('training_plan.set_weekly_goal').parse({ plan_id: PLAN, weekly_goal: 8 })).toThrow();
    expect(() => action('training_plan.set_weekly_goal').parse({ plan_id: PLAN, weekly_goal: 0 })).toThrow();
    await expect(action('training_plan.set_weekly_goal').summarize({ plan_id: SESSION, weekly_goal: 3 }))
      .rejects.toMatchObject({ code: 'MENTOR_ACTION_TARGET_NOT_FOUND' });
  });
});

describe('mentor training plan building (P2)', () => {
  const pushPullLegs = {
    name: 'Kraft 3er-Split',
    weekly_goal: 3,
    units: [
      { name: 'Push', type: 'strength', exercises: [{ exercise_id: BENCH, sets: [{ reps_min: 6, reps_max: 8, rir: 2 }, { reps_min: 6, reps_max: 8 }] }] },
      { name: 'Pull', type: 'strength', exercises: [{ exercise_id: ROW, sets: [{ reps_min: 8 }] }] },
      {
        name: 'Beine', type: 'strength', exercises: [
          { exercise_id: SQUAT, sets: [{ type: 'warmup', reps_min: 10, weight_kg: 40.123 }, { reps_min: 5, reps_max: 5, weight_kg: 80 }] },
          { new_exercise_name: 'Copenhagen Plank', main_muscle: 'abs', sets: [{ reps_min: 30, rest_seconds: 60 }] },
        ],
      },
      { name: 'Pause', type: 'rest' },
    ],
  };

  it('reads a plan with units, exercise names, target sets and the revision id', async () => {
    const { action } = setup();
    const { data } = await action('training.plan_detail').run({ plan_id: PLAN }) as { data: any };
    expect(data).toMatchObject({ id: PLAN, revision_id: REVISION, category: 'gym', weekly_goal: 3, next_unit: 1 });
    expect(data.units[1]).toEqual({
      name: 'Beine', type: 'strength',
      exercises: [{ exercise_id: SQUAT, name: 'Kniebeuge', note: 'Tief', sets: [{ type: 'work', reps_min: 5, reps_max: 5, weight_kg: 60, rir: 2, rest_seconds: 120 }] }],
    });
    await expect(action('training.plan_detail').run({ plan_id: SESSION })).rejects.toMatchObject({ code: 'MENTOR_ACTION_TARGET_NOT_FOUND' });
  });

  it('searches the exercise catalog for the authenticated user', async () => {
    const { action, services } = setup();
    const { data } = await action('training.exercises').run({ search: 'Kniebeuge' }) as { data: any };
    expect(services.exercises.list).toHaveBeenCalledWith(expect.objectContaining({ id: USER }), { search: 'Kniebeuge', limit: 30, page: 0 });
    expect(data.exercises).toEqual([{ id: SQUAT, name: 'Kniebeuge', category: 'strength', main_muscle: 'quadriceps', equipment: ['barbell'], own: false }]);
  });

  it('proposes a new plan and builds a valid Training V2 tree on confirm', async () => {
    const { action, services } = setup();
    expect(await action('training_plan.create').summarize(pushPullLegs))
      .toBe('Neuen Trainingsplan „Kraft 3er-Split“ anlegen (Gym, 3× pro Woche; Push, Pull, Beine, Pause)');
    expect(services.plans.create).not.toHaveBeenCalled();

    const result = await action('training_plan.create').run(pushPullLegs);
    expect(result.resultRef).toEqual({ plan_id: 'created-plan' });
    const [user, body] = services.plans.create.mock.calls[0] as [any, any];
    expect(user.id).toBe(USER);
    expect(body).toMatchObject({ name: 'Kraft 3er-Split', category: 'gym', weeklyGoal: 3, activateImmediately: false });
    expect(body.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.units.map((unit: any) => [unit.orderIndex, unit.unitType])).toEqual([[0, 'strength'], [1, 'strength'], [2, 'strength'], [3, 'rest']]);
    const legs = body.units[2].exercises;
    expect(legs[0].targetSets[0]).toMatchObject({ setType: 'warmup', targetReps: { minimum: 10, maximum: 10 }, targetWeightKg: 40.12, plannedRestSeconds: 90, targetRir: null });
    expect(legs[1].exerciseDraft).toMatchObject({ name: 'Copenhagen Plank', mainMuscle: 'abs', category: 'strength' });
    expect(body.units[1].exercises[0].targetSets[0].targetReps).toEqual({ minimum: 8, maximum: 8 });
  });

  it('names the plan that gets archived when the new plan starts right away', async () => {
    const { action } = setup();
    expect(await action('training_plan.create').summarize({ ...pushPullLegs, activate: true }))
      .toMatch(/und starten – „Push Pull Legs“ wird archiviert$/);
    expect(await action('training_plan.create').summarize({ ...pushPullLegs, activate: true, category: 'run', units: [{ name: 'Lauf', type: 'run' }] }))
      .toBe('Neuen Trainingsplan „Kraft 3er-Split“ anlegen (Laufen, 3× pro Woche; Lauf) und starten');
  });

  it('rejects invalid plans before they become proposals', async () => {
    const { action } = setup();
    await expect(action('training_plan.create').summarize({ ...pushPullLegs, units: [{ name: 'X', type: 'strength', exercises: [{ exercise_id: PLAN, sets: [{}] }] }] }))
      .rejects.toMatchObject({ code: 'MENTOR_ACTION_TARGET_NOT_FOUND' });
    expect(() => action('training_plan.create').parse({ ...pushPullLegs, units: [{ name: 'Leer', type: 'strength' }] })).toThrow();
    expect(() => action('training_plan.create').parse({ ...pushPullLegs, units: [{ name: 'Lauf', type: 'run', exercises: [{ exercise_id: SQUAT, sets: [{}] }] }] })).toThrow();
    expect(() => action('training_plan.create').parse({ ...pushPullLegs, weekly_goal: 8 })).toThrow();
    expect(() => action('training_plan.create').parse({ ...pushPullLegs, units: [{ name: 'X', type: 'strength', exercises: [{ exercise_id: SQUAT, new_exercise_name: 'Y', sets: [{}] }] }] })).toThrow();
    expect(() => action('training_plan.create').parse({ ...pushPullLegs, units: [{ name: 'X', type: 'strength', exercises: [{ exercise_id: SQUAT, sets: [{ reps_min: 10, reps_max: 5 }] }] }] })).toThrow();
  });

  it('edits a plan, keeps logical keys for unchanged parts and describes the changes', async () => {
    const { action, services } = setup();
    const update = {
      plan_id: PLAN,
      revision_id: REVISION,
      units: [
        { name: 'Push', type: 'strength', exercises: [{ exercise_id: BENCH, sets: [{ reps_min: 8, weight_kg: 60, rir: 2, rest_seconds: 120 }] }] },
        {
          name: 'Beine', type: 'strength', exercises: [
            { exercise_id: EXERCISE, sets: [{ reps_min: 10 }] },
            { exercise_id: SQUAT, note: 'Tief', sets: [{ reps_min: 5, weight_kg: 60, rir: 2, rest_seconds: 120 }] },
          ],
        },
      ],
    };
    expect(await action('training_plan.update').summarize(update))
      .toBe('Trainingsplan „Push Pull Legs“ ändern: „Beine“: + Bulgarian Split Squat links');

    await action('training_plan.update').run(update);
    const [, id, body] = services.plans.update.mock.calls[0] as [any, string, any];
    expect(id).toBe(PLAN);
    expect(body.expectedVersion).toBe(4);
    expect(body.name).toBe('Push Pull Legs');
    expect(body.units[0].logicalUnitKey).toBe('c1000000-0000-4000-8000-000000000001');
    expect(body.units[0].exercises[0].logicalTargetExerciseKey).toBe('c2000000-0000-4000-8000-000000000001');
    expect(body.units[0].exercises[0].targetSets[0].logicalTargetSetKey).toBe('c3000000-0000-4000-8000-000000000001');
    expect(body.units[1].logicalUnitKey).toBe('c1000000-0000-4000-8000-000000000002');
    const squat = body.units[1].exercises.find((exercise: any) => exercise.exerciseId === SQUAT);
    expect(squat.logicalTargetExerciseKey).toBe('c2000000-0000-4000-8000-000000000002');
    expect(squat.orderIndex).toBe(1);
    const split = body.units[1].exercises.find((exercise: any) => exercise.exerciseId === EXERCISE);
    expect(split.logicalTargetExerciseKey).not.toMatch(/^c2000000/);
  });

  it('summarizes renames, removed units and set changes', async () => {
    const { action } = setup();
    const summary = await action('training_plan.update').summarize({
      plan_id: PLAN, revision_id: REVISION, name: 'PPL neu',
      units: [{ name: 'Oberkörper', type: 'strength', exercises: [{ exercise_id: BENCH, sets: [{ reps_min: 10 }, { reps_min: 10 }] }] }],
    });
    expect(summary).toBe('Trainingsplan „Push Pull Legs“ ändern: Name → „PPL neu“; Einheit „Push“ → „Oberkörper“; „Oberkörper“: Sätze angepasst; Einheit „Beine“ entfernt');
  });

  it('refuses stale revisions, unchanged plans and unknown exercises', async () => {
    const { action, services } = setup();
    const unchanged = {
      plan_id: PLAN, revision_id: REVISION,
      units: [
        { name: 'Push', type: 'strength', exercises: [{ exercise_id: BENCH, sets: [{ reps_min: 8, weight_kg: 60, rir: 2, rest_seconds: 120 }] }] },
        { name: 'Beine', type: 'strength', exercises: [{ exercise_id: SQUAT, note: 'Tief', sets: [{ reps_min: 5, weight_kg: 60, rir: 2, rest_seconds: 120 }] }] },
      ],
    };
    await expect(action('training_plan.update').summarize(unchanged)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await expect(action('training_plan.update').summarize({ ...unchanged, revision_id: SESSION })).rejects.toMatchObject({ code: 'MENTOR_ACTION_CONFLICT' });
    await expect(action('training_plan.update').run({ ...unchanged, revision_id: SESSION })).rejects.toMatchObject({ code: 'MENTOR_ACTION_CONFLICT' });
    await expect(action('training_plan.update').summarize({ ...unchanged, units: [{ name: 'X', type: 'strength', exercises: [{ exercise_id: PLAN, sets: [{}] }] }] }))
      .rejects.toMatchObject({ code: 'MENTOR_ACTION_TARGET_NOT_FOUND' });
    await expect(action('training_plan.update').summarize({ ...unchanged, plan_id: SESSION })).rejects.toMatchObject({ code: 'MENTOR_ACTION_TARGET_NOT_FOUND' });
    expect(services.plans.update).not.toHaveBeenCalled();
  });
});
