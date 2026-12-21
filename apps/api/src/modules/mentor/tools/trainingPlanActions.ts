import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  createTrainingPlanInputSchema,
  TRAINING_V2_LIMITS,
  trainingPlanCategorySchema,
  trainingUnitTypeSchema,
  uiMuscleGroupSchema,
  updateTrainingPlanInputSchema,
  type PlanUnit,
  type PlanUnitInput,
  type TrainingPlanCategory,
  type TrainingUnitType,
} from '@grow/shared';
import type { AuthUser } from '../../../auth/types.js';
import { AppError } from '../../../errors/appError.js';
import type { MentorActionDefinition } from '../actions/mentorActionRegistry.js';
import type { createTrainingExerciseService } from '../../trainingExercises/trainingExerciseService.js';
import type { createTrainingPlanService } from '../../trainingPlans/trainingPlanService.js';
import { targetNotFound, textSchema } from './toolShared.js';

/**
 * P2: the mentor builds and edits the user's own training plans. Both are
 * proposals the user confirms; they go through the Training V2 plan service
 * (same validation, ownership and revision history as the app).
 *
 * The model works with a compact plan shape (units -> exercises -> sets).
 * The Training V2 tree needs stable logical keys, so an edit reuses the keys
 * of the current revision wherever a unit or exercise stays the same. That
 * keeps the cycle position and the exercise history linked to the plan.
 *
 * Still not offered: logging sessions, deleting plans.
 */
export type MentorPlanServices = {
  plans: Pick<ReturnType<typeof createTrainingPlanService>, 'list' | 'get' | 'create' | 'update'>;
  exercises: Pick<ReturnType<typeof createTrainingExerciseService>, 'list' | 'lookup'>;
};

const LOOKUP_CHUNK = 100;
const MAX_NOTE = 300;

const CATEGORY_LABELS: Record<TrainingPlanCategory, string> = {
  gym: 'Gym',
  run: 'Laufen',
  recovery: 'Regeneration',
};

function asUser(userId: string): AuthUser {
  return { id: userId, email: null, role: 'authenticated' };
}

function isClientError(error: unknown) {
  return error instanceof AppError && (error.statusCode === 404 || error.statusCode === 400);
}

const setSchema = z.object({
  type: z.enum(['warmup', 'work', 'drop']).default('work'),
  reps_min: z.number().int().min(1).max(TRAINING_V2_LIMITS.maxReps).optional(),
  reps_max: z.number().int().min(1).max(TRAINING_V2_LIMITS.maxReps).optional(),
  weight_kg: z.number().min(0).max(TRAINING_V2_LIMITS.maxWeightKg).optional(),
  rir: z.number().int().min(0).max(10).optional(),
  rest_seconds: z.number().int().min(0).max(TRAINING_V2_LIMITS.maxPlannedRestSeconds).default(90),
}).strict().refine(
  (set) => set.reps_min === undefined || set.reps_max === undefined || set.reps_min <= set.reps_max,
  { message: 'reps_min must not exceed reps_max', path: ['reps_max'] },
);

const exerciseSchema = z.object({
  exercise_id: z.string().uuid().optional(),
  new_exercise_name: textSchema(120).optional(),
  main_muscle: uiMuscleGroupSchema.optional(),
  note: z.string().trim().max(MAX_NOTE).optional(),
  sets: z.array(setSchema).min(1).max(TRAINING_V2_LIMITS.maxSetsPerExercise),
}).strict().refine(
  (exercise) => (exercise.exercise_id === undefined) !== (exercise.new_exercise_name === undefined),
  { message: 'Give exactly one of exercise_id or new_exercise_name.', path: ['exercise_id'] },
);

const unitSchema = z.object({
  name: textSchema(120),
  type: trainingUnitTypeSchema,
  exercises: z.array(exerciseSchema).max(TRAINING_V2_LIMITS.maxExercisesPerUnit).default([]),
}).strict().superRefine((unit, context) => {
  if (unit.type === 'strength' && unit.exercises.length === 0) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Strength units need at least one exercise.', path: ['exercises'] });
  }
  if ((unit.type === 'run' || unit.type === 'rest') && unit.exercises.length > 0) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Run and rest units have no exercises.', path: ['exercises'] });
  }
});

const unitsSchema = z.array(unitSchema).min(1).max(TRAINING_V2_LIMITS.maxPlanUnits);

type MentorUnit = z.infer<typeof unitSchema>;
type MentorExercise = z.infer<typeof exerciseSchema>;

const setJson = {
  type: 'object',
  additionalProperties: false,
  properties: {
    type: { type: 'string', enum: ['warmup', 'work', 'drop'], description: 'Default work.' },
    reps_min: { type: 'integer', minimum: 1 },
    reps_max: { type: 'integer', minimum: 1, description: 'Same as reps_min for a fixed rep target.' },
    weight_kg: { type: 'number', minimum: 0, description: 'Only when the user\'s history supports a weight.' },
    rir: { type: 'integer', minimum: 0, maximum: 10, description: 'Target reps in reserve.' },
    rest_seconds: { type: 'integer', minimum: 0, maximum: TRAINING_V2_LIMITS.maxPlannedRestSeconds, description: 'Default 90.' },
  },
} as const;

const unitsJson = {
  type: 'array',
  minItems: 1,
  maxItems: TRAINING_V2_LIMITS.maxPlanUnits,
  description: 'Units in cycle order (e.g. Push, Pull, Legs). The user trains them in this order.',
  items: {
    type: 'object',
    additionalProperties: false,
    required: ['name', 'type'],
    properties: {
      name: { type: 'string', maxLength: 120 },
      type: { type: 'string', enum: [...trainingUnitTypeSchema.options], description: 'strength needs exercises; run and rest have none.' },
      exercises: {
        type: 'array',
        maxItems: TRAINING_V2_LIMITS.maxExercisesPerUnit,
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['sets'],
          properties: {
            exercise_id: { type: 'string', description: 'id from training.exercises or training.plan_detail. Prefer this.' },
            new_exercise_name: { type: 'string', maxLength: 120, description: 'Only if no catalog exercise fits; creates a private exercise.' },
            main_muscle: { type: 'string', enum: [...uiMuscleGroupSchema.options], description: 'For new_exercise_name only.' },
            note: { type: 'string', maxLength: MAX_NOTE },
            sets: { type: 'array', minItems: 1, maxItems: TRAINING_V2_LIMITS.maxSetsPerExercise, items: setJson },
          },
        },
      },
    },
  },
} as const;

function exerciseCategoryFor(unitType: TrainingUnitType) {
  if (unitType === 'mobility') return 'mobility' as const;
  if (unitType === 'stretching') return 'stretching' as const;
  return 'strength' as const;
}

function repsFor(set: z.infer<typeof setSchema>) {
  const minimum = set.reps_min ?? set.reps_max;
  const maximum = set.reps_max ?? set.reps_min;
  return minimum === undefined || maximum === undefined ? null : { minimum, maximum };
}

/**
 * Builds the Training V2 plan units from the model's compact shape. With
 * `previous` (the current revision), unchanged units/exercises/sets keep their
 * logical keys.
 */
export function buildPlanUnits(units: MentorUnit[], previous: PlanUnit[] = []): PlanUnitInput[] {
  const drafts = new Map<string, { logicalKey: string; name: string; mainMuscle: z.infer<typeof uiMuscleGroupSchema>; category: ReturnType<typeof exerciseCategoryFor> }>();
  return units.map((unit, unitIndex) => {
    const before = previous[unitIndex]?.unitType === unit.type ? previous[unitIndex] : undefined;
    const usedExerciseKeys = new Set<string>();
    return {
      logicalUnitKey: before?.logicalUnitKey ?? randomUUID(),
      name: unit.name,
      unitType: unit.type,
      orderIndex: unitIndex,
      exercises: unit.exercises.map((exercise, exerciseIndex) => {
        const match = exercise.exercise_id
          ? before?.exercises.find((candidate) => (
            candidate.exerciseId === exercise.exercise_id && !usedExerciseKeys.has(candidate.logicalTargetExerciseKey)
          ))
          : undefined;
        if (match) usedExerciseKeys.add(match.logicalTargetExerciseKey);

        let reference: { exerciseId: string } | { exerciseDraft: NonNullable<ReturnType<typeof drafts.get>> };
        if (exercise.exercise_id) {
          reference = { exerciseId: exercise.exercise_id };
        } else {
          const name = exercise.new_exercise_name!;
          const key = name.toLocaleLowerCase('de-DE');
          let draft = drafts.get(key);
          if (!draft) {
            draft = { logicalKey: randomUUID(), name, mainMuscle: exercise.main_muscle ?? 'other', category: exerciseCategoryFor(unit.type) };
            drafts.set(key, draft);
          }
          reference = { exerciseDraft: draft };
        }

        return {
          logicalTargetExerciseKey: match?.logicalTargetExerciseKey ?? randomUUID(),
          ...reference,
          orderIndex: exerciseIndex,
          note: exercise.note ? exercise.note : null,
          targetSets: exercise.sets.map((set, setIndex) => ({
            logicalTargetSetKey: match?.targetSets[setIndex]?.logicalTargetSetKey ?? randomUUID(),
            orderIndex: setIndex,
            setType: set.type,
            targetWeightKg: set.weight_kg === undefined ? null : Math.round(set.weight_kg * 100) / 100,
            targetReps: repsFor(set),
            targetRir: set.rir ?? null,
            plannedRestSeconds: set.rest_seconds,
            importedFromLegacyPlan: false,
          })),
        };
      }),
    };
  });
}

function invalidPlan(error: z.ZodError): AppError {
  const issue = error.issues[0];
  const where = issue?.path.join('.') || 'plan';
  return new AppError(400, 'VALIDATION_ERROR', `The training plan is invalid at ${where}: ${issue?.message ?? 'invalid'}`);
}

function setSignature(set: { setType: string; targetReps: { minimum: number; maximum: number } | null; targetWeightKg: number | null; targetRir: number | null; plannedRestSeconds: number }) {
  return [set.setType, set.targetReps?.minimum, set.targetReps?.maximum, set.targetWeightKg, set.targetRir, set.plannedRestSeconds].join('|');
}

export function createTrainingPlanActions(
  getServices: () => MentorPlanServices,
): MentorActionDefinition[] {
  const planIdSchema = z.object({ plan_id: z.string().uuid() }).strict();
  const exercisesSchema = z.object({
    search: z.string().trim().min(1).max(120).optional(),
    category: z.enum(['strength', 'cardio', 'mobility', 'stretching']).optional(),
    muscle: z.string().trim().min(1).max(50).optional(),
  }).strict();
  const createSchema = z.object({
    name: textSchema(120),
    category: trainingPlanCategorySchema.default('gym'),
    weekly_goal: z.number().int().min(TRAINING_V2_LIMITS.minWeeklyGoal).max(TRAINING_V2_LIMITS.maxWeeklyGoal),
    activate: z.boolean().default(false),
    units: unitsSchema,
  }).strict();
  const updateSchema = z.object({
    plan_id: z.string().uuid(),
    revision_id: z.string().uuid(),
    name: textSchema(120).optional(),
    units: unitsSchema,
  }).strict();

  async function requirePlan(userId: string, planId: string) {
    try {
      return await getServices().plans.get(asUser(userId), planId);
    } catch (error) {
      if (isClientError(error)) throw targetNotFound('Training plan');
      throw error;
    }
  }

  /** Names of visible exercises (system + the user's own); throws for unknown ids. */
  async function exerciseNames(userId: string, ids: string[], { strict }: { strict: boolean }) {
    const unique = [...new Set(ids)];
    const names = new Map<string, string>();
    for (let index = 0; index < unique.length; index += LOOKUP_CHUNK) {
      const chunk = unique.slice(index, index + LOOKUP_CHUNK);
      const { exercises } = await getServices().exercises.lookup(asUser(userId), { ids: chunk });
      for (const exercise of exercises) names.set(exercise.id, exercise.name);
    }
    if (strict) {
      const missing = unique.find((id) => !names.has(id));
      if (missing) throw targetNotFound(`Exercise ${missing}`);
    }
    return names;
  }

  function mentorExerciseIds(units: MentorUnit[]) {
    return units.flatMap((unit) => unit.exercises.flatMap((exercise) => (exercise.exercise_id ? [exercise.exercise_id] : [])));
  }

  function exerciseLabel(exercise: MentorExercise, names: Map<string, string>) {
    return exercise.exercise_id ? names.get(exercise.exercise_id) ?? 'Übung' : exercise.new_exercise_name!;
  }

  function buildCreateInput(input: z.infer<typeof createSchema>) {
    const parsed = createTrainingPlanInputSchema.safeParse({
      idempotencyKey: randomUUID(),
      name: input.name,
      category: input.category,
      weeklyGoal: input.weekly_goal,
      activateImmediately: input.activate,
      units: buildPlanUnits(input.units),
    });
    if (!parsed.success) throw invalidPlan(parsed.error);
    return parsed.data;
  }

  async function buildUpdateInput(userId: string, input: z.infer<typeof updateSchema>) {
    const plan = await requirePlan(userId, input.plan_id);
    if (plan.currentRevisionId !== input.revision_id) {
      throw new AppError(409, 'MENTOR_ACTION_CONFLICT', 'The plan changed since it was read. Read training.plan_detail again.');
    }
    const parsed = updateTrainingPlanInputSchema.safeParse({
      expectedVersion: plan.version,
      name: input.name ?? plan.name,
      units: buildPlanUnits(input.units, plan.revision.units),
    });
    if (!parsed.success) throw invalidPlan(parsed.error);
    return { plan, body: parsed.data };
  }

  return [
    {
      type: 'training.plan_detail',
      kind: 'read',
      description: 'Read one training plan with its units, exercises and target sets (reps, weight, reps in reserve, rest). Required before training_plan.update; returns the revision_id to pass there. Get plan ids from training.overview.',
      inputSchema: planIdSchema,
      jsonSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['plan_id'],
        properties: { plan_id: { type: 'string', description: 'id from training.overview' } },
      },
      summarize: () => 'Trainingsplan lesen',
      async execute(userId, input: z.infer<typeof planIdSchema>) {
        const plan = await requirePlan(userId, input.plan_id);
        const units = plan.revision.units;
        const names = await exerciseNames(userId, units.flatMap((unit) => unit.exercises.map((exercise) => exercise.exerciseId)), { strict: false });
        return {
          data: {
            id: plan.id,
            revision_id: plan.currentRevisionId,
            name: plan.name,
            status: plan.status,
            category: plan.category ?? 'gym',
            weekly_goal: plan.weeklyGoal,
            next_unit: plan.nextUnit ? units.findIndex((unit) => unit.id === plan.nextUnit?.id) : null,
            units: units.map((unit) => ({
              name: unit.name,
              type: unit.unitType,
              exercises: unit.exercises.map((exercise) => ({
                exercise_id: exercise.exerciseId,
                name: names.get(exercise.exerciseId) ?? null,
                note: exercise.note,
                sets: exercise.targetSets.map((set) => ({
                  type: set.setType,
                  reps_min: set.targetReps?.minimum ?? null,
                  reps_max: set.targetReps?.maximum ?? null,
                  weight_kg: set.targetWeightKg,
                  rir: set.targetRir,
                  rest_seconds: set.plannedRestSeconds,
                })),
              })),
            })),
          },
        };
      },
    },
    {
      type: 'training.exercises',
      kind: 'read',
      description: "Search the exercise catalog (Grow exercises and the user's own) for exercise ids to use in a training plan. Search by name, e.g. 'Kniebeuge' or 'squat'.",
      inputSchema: exercisesSchema,
      jsonSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          search: { type: 'string', maxLength: 120 },
          category: { type: 'string', enum: ['strength', 'cardio', 'mobility', 'stretching'] },
          muscle: { type: 'string', maxLength: 50 },
        },
      },
      summarize: () => 'Übungskatalog durchsuchen',
      async execute(userId, input: z.infer<typeof exercisesSchema>) {
        const result = await getServices().exercises.list(asUser(userId), { ...input, limit: 30, page: 0 });
        return {
          data: {
            exercises: result.exercises.map((exercise) => ({
              id: exercise.id,
              name: exercise.name,
              category: exercise.category,
              main_muscle: exercise.mainMuscle,
              equipment: exercise.equipment,
              own: exercise.scope === 'user',
            })),
            has_more: result.pagination.hasMore,
          },
        };
      },
    },
    {
      type: 'training_plan.create',
      kind: 'write',
      description: "Propose a new training plan built for the user. Ask first about goal, experience, days per week, equipment and injuries. Use exercise ids from training.exercises. With activate=true it becomes the active plan of its category and the current one is archived.",
      inputSchema: createSchema,
      jsonSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'weekly_goal', 'units'],
        properties: {
          name: { type: 'string', maxLength: 120 },
          category: { type: 'string', enum: [...trainingPlanCategorySchema.options], description: 'gym, run or recovery. Default gym. Fixed after creation.' },
          weekly_goal: { type: 'integer', minimum: TRAINING_V2_LIMITS.minWeeklyGoal, maximum: TRAINING_V2_LIMITS.maxWeeklyGoal, description: 'Sessions per week.' },
          activate: { type: 'boolean', description: 'Only when the user wants to start it right away.' },
          units: unitsJson,
        },
      },
      async summarize(input: z.infer<typeof createSchema>, userId) {
        await exerciseNames(userId, mentorExerciseIds(input.units), { strict: true });
        buildCreateInput(input);
        const unitNames = input.units.slice(0, 5).map((unit) => unit.name).join(', ');
        const more = input.units.length > 5 ? ', …' : '';
        const base = `Neuen Trainingsplan „${input.name}“ anlegen (${CATEGORY_LABELS[input.category]}, ${input.weekly_goal}× pro Woche; ${unitNames}${more})`;
        if (!input.activate) return base;
        const plans = await getServices().plans.list(asUser(userId));
        const current = plans.find((plan) => plan.status === 'active' && (plan.category ?? 'gym') === input.category);
        return current ? `${base} und starten – „${current.name}“ wird archiviert` : `${base} und starten`;
      },
      async execute(userId, input: z.infer<typeof createSchema>) {
        const plan = await getServices().plans.create(asUser(userId), buildCreateInput(input));
        return { resultRef: { plan_id: plan.id } };
      },
    },
    {
      type: 'training_plan.update',
      kind: 'write',
      description: "Propose changes to one of the user's training plans: exercises, sets, reps, weights, rest, unit names or order. Read training.plan_detail first and send the complete new list of units (unchanged ones included) with its revision_id. Completed sessions stay unchanged.",
      inputSchema: updateSchema,
      jsonSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['plan_id', 'revision_id', 'units'],
        properties: {
          plan_id: { type: 'string' },
          revision_id: { type: 'string', description: 'revision_id from training.plan_detail' },
          name: { type: 'string', maxLength: 120, description: 'Only to rename the plan.' },
          units: unitsJson,
        },
      },
      async summarize(input: z.infer<typeof updateSchema>, userId) {
        const { plan, body } = await buildUpdateInput(userId, input);
        const before = plan.revision.units;
        const names = await exerciseNames(userId, [
          ...mentorExerciseIds(input.units),
          ...before.flatMap((unit) => unit.exercises.map((exercise) => exercise.exerciseId)),
        ], { strict: false });
        const missing = mentorExerciseIds(input.units).find((id) => !names.has(id));
        if (missing) throw targetNotFound(`Exercise ${missing}`);

        const changes: string[] = [];
        if (body.name !== plan.name) changes.push(`Name → „${body.name}“`);
        input.units.forEach((unit, index) => {
          const old = before[index];
          if (!old) {
            changes.push(`neue Einheit „${unit.name}“`);
            return;
          }
          const label = `„${unit.name}“`;
          if (old.name !== unit.name) changes.push(`Einheit „${old.name}“ → ${label}`);
          if (old.unitType !== unit.type) changes.push(`${label} ist jetzt ${unit.type}`);
          const oldIds = old.exercises.map((exercise) => exercise.exerciseId);
          const newIds = mentorExerciseIds([unit]);
          const added = unit.exercises.filter((exercise) => !exercise.exercise_id || !oldIds.includes(exercise.exercise_id));
          const removed = old.exercises.filter((exercise) => !newIds.includes(exercise.exerciseId));
          if (added.length) changes.push(`${label}: + ${added.map((exercise) => exerciseLabel(exercise, names)).join(', ')}`);
          if (removed.length) changes.push(`${label}: − ${removed.map((exercise) => names.get(exercise.exerciseId) ?? 'Übung').join(', ')}`);
          const newUnit = body.units[index];
          const setsChanged = newUnit.exercises.some((exercise) => {
            const previous = old.exercises.find((candidate) => candidate.logicalTargetExerciseKey === exercise.logicalTargetExerciseKey);
            if (!previous) return false;
            return previous.targetSets.length !== exercise.targetSets.length
              || previous.targetSets.some((set, setIndex) => setSignature(set) !== setSignature(exercise.targetSets[setIndex]))
              || (previous.note ?? null) !== exercise.note;
          });
          const keptKeys = new Set(newUnit.exercises.map((exercise) => exercise.logicalTargetExerciseKey));
          const oldOrder = old.exercises.map((exercise) => exercise.logicalTargetExerciseKey).filter((key) => keptKeys.has(key));
          const newOrder = newUnit.exercises.map((exercise) => exercise.logicalTargetExerciseKey).filter((key) => oldOrder.includes(key));
          if (setsChanged) changes.push(`${label}: Sätze angepasst`);
          if (oldOrder.join() !== newOrder.join()) changes.push(`${label}: Reihenfolge geändert`);
        });
        before.slice(input.units.length).forEach((unit) => changes.push(`Einheit „${unit.name}“ entfernt`));
        if (changes.length === 0) {
          throw new AppError(400, 'VALIDATION_ERROR', 'The proposal does not change the plan.');
        }
        return `Trainingsplan „${plan.name}“ ändern: ${changes.join('; ')}`;
      },
      async execute(userId, input: z.infer<typeof updateSchema>) {
        const { body } = await buildUpdateInput(userId, input);
        await getServices().plans.update(asUser(userId), input.plan_id, body);
        return { resultRef: { plan_id: input.plan_id } };
      },
    },
  ];
}
