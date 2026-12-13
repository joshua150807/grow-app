import { z } from 'zod';

export const RUN_SOURCES = ['apple_health', 'health_connect'] as const;
export const MAX_RUN_DURATION_SECONDS = 48 * 60 * 60;
export const MAX_RUN_DISTANCE_METERS = 1_000_000;
export const MAX_RUNS_PER_IMPORT = 100;
/** Health-Daten können Pausen enthalten: Dauer darf höchstens Start→Ende plus diese Toleranz sein. */
export const RUN_DURATION_TOLERANCE_SECONDS = 60;
/** Erlaubte Abweichung von Geräteuhr zu Serveruhr für Zeitpunkte in der Zukunft. */
export const RUN_FUTURE_TOLERANCE_MS = 5 * 60 * 1000;
export const MIN_RUN_STARTED_AT = '2000-01-01T00:00:00.000Z';

const optionalText = (max: number) => z
  .string()
  .trim()
  .max(max)
  .transform((value) => (value.length > 0 ? value : null))
  .nullable()
  .optional()
  .transform((value) => value ?? null);

export const runImportItemSchema = z.object({
  source: z.enum(RUN_SOURCES),
  external_id: z.string().trim().min(1).max(200),
  source_app_name: optionalText(120),
  source_app_id: optionalText(200),
  started_at: z.string().datetime({ offset: true }),
  ended_at: z.string().datetime({ offset: true }),
  duration_seconds: z.number().int().positive().max(MAX_RUN_DURATION_SECONDS),
  distance_meters: z
    .number()
    .finite()
    .min(0)
    .max(MAX_RUN_DISTANCE_METERS)
    .nullable()
    .optional()
    .transform((value) => (value === undefined || value === null ? null : Math.round(value * 10) / 10)),
}).strict().superRefine((run, context) => {
  const startedAt = Date.parse(run.started_at);
  const endedAt = Date.parse(run.ended_at);
  if (startedAt < Date.parse(MIN_RUN_STARTED_AT)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'started_at is too far in the past.',
      path: ['started_at'],
    });
  }
  if (endedAt <= startedAt) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'ended_at must be after started_at.',
      path: ['ended_at'],
    });
    return;
  }
  const elapsedSeconds = (endedAt - startedAt) / 1000;
  if (run.duration_seconds > elapsedSeconds + RUN_DURATION_TOLERANCE_SECONDS) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'duration_seconds must not exceed the time between started_at and ended_at.',
      path: ['duration_seconds'],
    });
  }
});

export const runImportRequestSchema = z.object({
  runs: z.array(runImportItemSchema).min(1).max(MAX_RUNS_PER_IMPORT),
}).strict().superRefine((input, context) => {
  const seen = new Set<string>();
  input.runs.forEach((run, index) => {
    const key = `${run.source}:${run.external_id}`;
    if (seen.has(key)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Each run may only appear once per import.',
        path: ['runs', index, 'external_id'],
      });
    }
    seen.add(key);
  });
});

export const runListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: z.string().datetime({ offset: true }).optional(),
}).strict();

export const runIdSchema = z.string().uuid();

// Die Training-Tabellen sind älter als die Migrationen: IDs können uuid oder bigint sein.
export const trainingDayIdSchema = z.union([
  z.string().uuid(),
  z.string().regex(/^[1-9][0-9]{0,18}$/),
]);

/** Alter Trainingsplan: Lauftag. */
export const runAssignLegacyRequestSchema = z.object({
  day_id: trainingDayIdSchema,
}).strict();

/** Training V2: Lauf-Einheit eines eigenen Plans. */
export const runAssignV2RequestSchema = z.object({
  plan_id: z.string().uuid(),
  unit_id: z.string().uuid(),
}).strict();

export const runAssignRequestSchema = z.union([runAssignLegacyRequestSchema, runAssignV2RequestSchema]);

export const runResponseSchema = z.object({
  id: z.string().uuid(),
  source: z.enum(RUN_SOURCES),
  external_id: z.string(),
  source_app_name: z.string().nullable(),
  source_app_id: z.string().nullable(),
  started_at: z.string(),
  ended_at: z.string(),
  duration_seconds: z.number().int(),
  distance_meters: z.number().nullable(),
  pace_seconds_per_km: z.number().int().nullable(),
  training_session_id: z.string().nullable(),
  training_day_id: z.string().nullable(),
  training_day_name: z.string().nullable(),
  training_session_v2_id: z.string().nullable(),
  training_plan_id: z.string().nullable(),
  training_unit_id: z.string().nullable(),
  training_unit_name: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type RunSource = typeof RUN_SOURCES[number];
export type RunImportItem = z.infer<typeof runImportItemSchema>;
export type RunImportInput = z.infer<typeof runImportRequestSchema>;
export type RunListQuery = z.infer<typeof runListQuerySchema>;
export type RunResponse = z.infer<typeof runResponseSchema>;
export type RunAssignInput = z.infer<typeof runAssignRequestSchema>;
export type RunAssignV2Input = z.infer<typeof runAssignV2RequestSchema>;
