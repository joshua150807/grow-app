import { z } from 'zod';
import { TRAINING_V2_LIMITS } from '@grow/shared';
import type { AuthUser } from '../../../auth/types.js';
import { AppError } from '../../../errors/appError.js';
import type { MentorActionContext, MentorActionDefinition } from '../actions/mentorActionRegistry.js';
import type { createTrainingPlanService } from '../../trainingPlans/trainingPlanService.js';
import type { createTrainingSessionService } from '../../trainingSessions/trainingSessionService.js';
import type { createTrainingAnalyticsService } from '../../trainingSessions/trainingAnalyticsService.js';
import type { createTrainingTemplateService } from '../../trainingTemplates/trainingTemplateService.js';
import type { createTrainingExerciseService } from '../../trainingExercises/trainingExerciseService.js';
import { targetNotFound } from './toolShared.js';
import { createTrainingPlanActions } from './trainingPlanActions.js';

/**
 * Training V2 for the mentor. All reads and writes go through the existing
 * training services, so the mentor gets exactly the validation, ownership
 * checks and data shapes the app uses.
 *
 * Building and editing plans: see trainingPlanActions.ts (P2).
 *
 * Deliberately not offered: logging or editing sessions (sessions are
 * recorded set by set in the app and are immutable, like deep work, so the
 * history stays trustworthy) and deleting anything.
 */
export type MentorTrainingServices = {
  plans: Pick<ReturnType<typeof createTrainingPlanService>, 'list' | 'get' | 'create' | 'update' | 'updateWeeklyGoal'>;
  exercises: Pick<ReturnType<typeof createTrainingExerciseService>, 'list' | 'lookup'>;
  sessions: Pick<ReturnType<typeof createTrainingSessionService>, 'listHistory' | 'getHistory' | 'getStats'>;
  analytics: Pick<ReturnType<typeof createTrainingAnalyticsService>, 'records' | 'progress' | 'exercise'>;
  templates: Pick<ReturnType<typeof createTrainingTemplateService>, 'list' | 'get' | 'activate'>;
};

const MAX_NOTE_CHARS = 300;

function asUser(userId: string): AuthUser {
  return { id: userId, email: null, role: 'authenticated' };
}

function clip(value: string | null | undefined, max = MAX_NOTE_CHARS): string | null {
  if (!value) return null;
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

function durationMinutes(session: { startedAt: string | null; endedAt: string | null; pausedDurationSeconds: number }) {
  if (!session.startedAt || !session.endedAt) return null;
  const seconds = (Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 1000 - session.pausedDurationSeconds;
  return seconds > 0 ? Math.round(seconds / 60) : null;
}

/** Maps training-service "not found" errors to the mentor's error code. */
function isNotFound(error: unknown) {
  return error instanceof AppError && error.statusCode === 404;
}

export function createTrainingActions(
  getServices: () => MentorTrainingServices,
  context: MentorActionContext,
): MentorActionDefinition[] {
  const empty = z.object({}).strict();
  const emptyJson = { type: 'object', properties: {}, additionalProperties: false };
  const period = z.enum(['7', '30', '90', 'all']).default('30');

  const historySchema = z.object({
    limit: z.number().int().min(1).max(30).default(10),
    page: z.number().int().min(0).max(1000).default(0),
  }).strict();
  const sessionSchema = z.object({ session_id: z.string().uuid() }).strict();
  const recordsSchema = z.object({ search: z.string().trim().max(100).default('') }).strict();
  const progressSchema = z.object({ period }).strict();
  const exerciseProgressSchema = z.object({ exercise_id: z.string().uuid(), period }).strict();
  const activateSchema = z.object({ template_id: z.string().uuid() }).strict();
  const weeklyGoalSchema = z.object({ plan_id: z.string().uuid(), weekly_goal: z.number().int().min(TRAINING_V2_LIMITS.minWeeklyGoal).max(TRAINING_V2_LIMITS.maxWeeklyGoal) }).strict();

  /** One active plan per category (gym, run, recovery). */
  async function activePlanName(userId: string, category: string = 'gym') {
    const plans = await getServices().plans.list(asUser(userId));
    return plans.find((plan) => plan.status === 'active' && (plan.category ?? 'gym') === category)?.name ?? null;
  }

  async function requireTemplate(userId: string, templateId: string) {
    try {
      return await getServices().templates.get(asUser(userId), { templateId });
    } catch (error) {
      if (isNotFound(error)) throw targetNotFound('Training template');
      throw error;
    }
  }

  async function requirePlan(userId: string, planId: string) {
    try {
      return await getServices().plans.get(asUser(userId), planId);
    } catch (error) {
      if (isNotFound(error) || (error instanceof AppError && error.statusCode === 400)) throw targetNotFound('Training plan');
      throw error;
    }
  }

  return [
    {
      type: 'training.overview',
      kind: 'read',
      description: "Read the user's training plans (active, draft, archived, category gym/run/recovery, weekly goal) and overall totals (sessions, training time, volume). Start here for any training question. One plan per category can be active.",
      inputSchema: empty,
      jsonSchema: emptyJson,
      summarize: () => 'Training-Überblick lesen',
      async execute(userId) {
        const services = getServices();
        const [plans, stats] = await Promise.all([
          services.plans.list(asUser(userId)),
          services.sessions.getStats(asUser(userId)),
        ]);
        return {
          data: {
            plans: plans.map((plan) => ({
              id: plan.id,
              name: plan.name,
              status: plan.status,
              category: plan.category ?? 'gym',
              weekly_goal: plan.weeklyGoal,
              activated_at: plan.activatedAt,
              from_grow_template: plan.sourceTemplateId !== null,
            })),
            totals: {
              sessions: stats.totalSessions,
              training_minutes: Math.round(stats.totalDurationSeconds / 60),
              volume_kg: stats.totalVolumeKg,
            },
          },
        };
      },
    },
    {
      type: 'training.history',
      kind: 'read',
      description: 'Read the list of past training sessions, newest first (date, plan, unit, status, duration). Use training.session_detail for exercises, sets and notes.',
      inputSchema: historySchema,
      jsonSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          limit: { type: 'integer', minimum: 1, maximum: 30 },
          page: { type: 'integer', minimum: 0 },
        },
      },
      summarize: () => 'Trainingsverlauf lesen',
      async execute(userId, input: z.infer<typeof historySchema>) {
        const result = await getServices().sessions.listHistory(asUser(userId), { limit: input.limit, page: input.page });
        return {
          data: {
            sessions: result.sessions.map((session) => ({
              id: session.id,
              date: session.startedAt ?? session.createdAt,
              plan: session.planName,
              unit: session.unitName,
              unit_type: session.unitType,
              status: session.status,
              duration_minutes: durationMinutes(session),
            })),
            has_more: result.pagination.hasMore,
          },
        };
      },
    },
    {
      type: 'training.session_detail',
      kind: 'read',
      description: 'Read one past session with every exercise, every set (weight, reps, reps in reserve, set type) and the notes the user wrote, e.g. about pain or injuries. Get session ids from training.history.',
      inputSchema: sessionSchema,
      jsonSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['session_id'],
        properties: { session_id: { type: 'string', description: 'id from training.history' } },
      },
      summarize: () => 'Trainingseinheit lesen',
      async execute(userId, input: z.infer<typeof sessionSchema>) {
        let session;
        try {
          ({ session } = await getServices().sessions.getHistory(asUser(userId), { sessionId: input.session_id }));
        } catch (error) {
          if (isNotFound(error)) throw targetNotFound('Training session');
          throw error;
        }
        return {
          data: {
            id: session.id,
            date: session.startedAt ?? session.createdAt,
            plan: session.planName,
            unit: session.unitName,
            status: session.status,
            duration_minutes: durationMinutes(session),
            exercises: session.exercises.map((exercise) => ({
              exercise_id: exercise.exerciseId,
              name: exercise.exerciseName,
              main_muscle: exercise.exerciseMainMuscle,
              note: clip(exercise.note),
              sets: exercise.sets.map((set) => ({
                type: set.setType,
                weight_kg: set.weightKg,
                reps: set.reps,
                rir: set.rir,
                note: clip(set.note),
              })),
            })),
          },
        };
      },
    },
    {
      type: 'training.records',
      kind: 'read',
      description: "Read the user's personal records per exercise (heaviest load, most reps, best set volume, best session volume). Optional search by exercise name.",
      inputSchema: recordsSchema,
      jsonSchema: {
        type: 'object',
        additionalProperties: false,
        properties: { search: { type: 'string', maxLength: 100 } },
      },
      summarize: () => 'Persönliche Rekorde lesen',
      async execute(userId, input: z.infer<typeof recordsSchema>) {
        const result = await getServices().analytics.records(asUser(userId), { search: input.search, page: 0 });
        return {
          data: {
            exercises: result.exercises.map((exercise) => ({
              exercise_id: exercise.exerciseId,
              name: exercise.name,
              sessions: exercise.sessionCount,
              records: exercise.records.map((record) => ({
                metric: record.metric,
                value: record.value,
                weight_kg: record.weightKg,
                date: record.date,
              })),
            })),
            total_exercises: result.pagination.total,
          },
        };
      },
    },
    {
      type: 'training.progress',
      kind: 'read',
      description: 'Read training consistency and volume over a period (7, 30, 90 days or all): completed sessions, active days, training time, volume, per week and month.',
      inputSchema: progressSchema,
      jsonSchema: {
        type: 'object',
        additionalProperties: false,
        properties: { period: { type: 'string', enum: ['7', '30', '90', 'all'] } },
      },
      summarize: () => 'Trainingsfortschritt lesen',
      async execute(userId, input: z.infer<typeof progressSchema>) {
        const result = await getServices().analytics.progress(asUser(userId), { period: input.period, timeZone: context.timeZone });
        return {
          data: {
            period_days: result.period,
            from: result.from,
            through: result.through,
            completed_sessions: result.completedSessions,
            active_days: result.activeDays,
            training_minutes: result.durationSeconds === null ? null : Math.round(result.durationSeconds / 60),
            volume_kg: result.volumeKg,
            weeks: result.weeks.map((week) => ({
              week_start: week.date,
              sessions: week.sessions,
              volume_kg: week.volumeKg,
            })),
          },
        };
      },
    },
    {
      type: 'training.exercise_progress',
      kind: 'read',
      description: 'Read how one exercise developed over time: every session with its loads (weight x reps) and volume. Compare exercises, e.g. left and right side variants, to spot imbalances. Get exercise ids from training.records or training.session_detail.',
      inputSchema: exerciseProgressSchema,
      jsonSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['exercise_id'],
        properties: {
          exercise_id: { type: 'string' },
          period: { type: 'string', enum: ['7', '30', '90', 'all'] },
        },
      },
      summarize: () => 'Übungsverlauf lesen',
      async execute(userId, input: z.infer<typeof exerciseProgressSchema>) {
        let result;
        try {
          result = await getServices().analytics.exercise(
            asUser(userId),
            { exerciseId: input.exercise_id },
            { period: input.period, timeZone: context.timeZone, page: 0 },
          );
        } catch (error) {
          if (isNotFound(error)) throw targetNotFound('Exercise');
          throw error;
        }
        return {
          data: {
            exercise: result.exercise ? { name: result.exercise.name, load_type: result.exercise.loadType } : null,
            sessions: result.points.map((point) => ({
              date: point.date,
              loads: point.loads.map((load) => ({ weight_kg: load.weightKg, reps: load.reps })),
              volume_kg: point.volumeKg,
              best_set_volume_kg: point.bestSetVolumeKg,
            })),
            total_sessions: result.pagination.total,
          },
        };
      },
    },
    {
      type: 'training.templates',
      kind: 'read',
      description: "Read the Grow training templates the user can start from (name, description, whether already saved or active). Use before suggesting a template.",
      inputSchema: empty,
      jsonSchema: emptyJson,
      summarize: () => 'Grow-Trainingsvorlagen lesen',
      async execute(userId) {
        const templates = await getServices().templates.list(asUser(userId));
        return {
          data: {
            templates: templates.map(({ template, userPlan }) => ({
              id: template.id,
              name: template.name,
              description: clip(template.description),
              is_active: userPlan.isActive,
              is_saved: userPlan.isSaved,
            })),
          },
        };
      },
    },
    {
      type: 'training_template.activate',
      kind: 'write',
      description: 'Propose starting a Grow training template as the active plan. The current active plan gets archived (it can be reactivated later). Only when the user wants to switch.',
      inputSchema: activateSchema,
      jsonSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['template_id'],
        properties: { template_id: { type: 'string', description: 'id from training.templates' } },
      },
      async summarize(input: z.infer<typeof activateSchema>, userId) {
        const { template, userPlan } = await requireTemplate(userId, input.template_id);
        if (userPlan.isActive) {
          throw new AppError(409, 'MENTOR_ACTION_CONFLICT', 'This template is already the active plan.');
        }
        const current = await activePlanName(userId, template.category ?? 'gym');
        return current
          ? `Grow-Vorlage „${template.name}“ als aktiven Trainingsplan starten (dein Plan „${current}“ wird archiviert)`
          : `Grow-Vorlage „${template.name}“ als aktiven Trainingsplan starten`;
      },
      async execute(userId, input: z.infer<typeof activateSchema>) {
        let result;
        try {
          result = await getServices().templates.activate(asUser(userId), { templateId: input.template_id });
        } catch (error) {
          if (isNotFound(error)) throw targetNotFound('Training template');
          throw error;
        }
        return { resultRef: { template_id: input.template_id, plan_id: result?.userPlan?.userPlanId ?? null } };
      },
    },
    ...createTrainingPlanActions(getServices),
    {
      type: 'training_plan.set_weekly_goal',
      kind: 'write',
      description: 'Propose changing how many sessions per week a training plan aims for. Use training.overview first.',
      inputSchema: weeklyGoalSchema,
      jsonSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['plan_id', 'weekly_goal'],
        properties: {
          plan_id: { type: 'string', description: 'id from training.overview' },
          weekly_goal: { type: 'integer', minimum: TRAINING_V2_LIMITS.minWeeklyGoal, maximum: TRAINING_V2_LIMITS.maxWeeklyGoal },
        },
      },
      async summarize(input: z.infer<typeof weeklyGoalSchema>, userId) {
        const plan = await requirePlan(userId, input.plan_id);
        return `Wochenziel von „${plan.name}“ auf ${input.weekly_goal} ${input.weekly_goal === 1 ? 'Einheit' : 'Einheiten'} pro Woche setzen`;
      },
      async execute(userId, input: z.infer<typeof weeklyGoalSchema>) {
        const plan = await requirePlan(userId, input.plan_id);
        await getServices().plans.updateWeeklyGoal(asUser(userId), input.plan_id, {
          expectedVersion: plan.version,
          weeklyGoal: input.weekly_goal,
        });
        return { resultRef: { plan_id: input.plan_id } };
      },
    },
  ];
}
