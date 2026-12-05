import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../src/errors/appError.js';
import { createTrainingActions, type MentorTrainingServices } from '../src/modules/mentor/tools/trainingActions.js';
import { createMentorActionRegistry } from '../src/modules/mentor/actions/mentorActionRegistry.js';

const USER = '11111111-1111-4111-8111-111111111111';
const PLAN = '22222222-2222-4222-8222-222222222222';
const SESSION = '33333333-3333-4333-8333-333333333333';
const EXERCISE = '44444444-4444-4444-8444-444444444444';
const TEMPLATE = '55555555-5555-4555-8555-555555555555';

const notFound = () => new AppError(404, 'NOT_FOUND', 'not found');

function fakeServices() {
  const plans = [
    { id: PLAN, name: 'Push Pull Legs', status: 'active', version: 4, weeklyGoal: 3, activatedAt: '2026-11-01T10:00:00.000Z', sourceTemplateId: null },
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
  it('registers read tools and only two write tools, without session logging or deletes', () => {
    const { registry } = setup();
    expect(registry.list().map((definition) => `${definition.kind}:${definition.type}`)).toEqual([
      'read:training.overview', 'read:training.history', 'read:training.session_detail', 'read:training.records',
      'read:training.progress', 'read:training.exercise_progress', 'read:training.templates',
      'write:training_template.activate', 'write:training_plan.set_weekly_goal',
    ]);
  });

  it('summarizes plans and totals for the authenticated user', async () => {
    const { action, services } = setup();
    const { data } = await action('training.overview').run({}) as { data: any };
    expect(services.plans.list).toHaveBeenCalledWith(expect.objectContaining({ id: USER }));
    expect(data.plans[0]).toEqual({
      id: PLAN, name: 'Push Pull Legs', status: 'active', weekly_goal: 3,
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
