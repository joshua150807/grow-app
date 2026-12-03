import { z } from 'zod';

const MAX_REORDER_ITEMS = 500;
const uuidSchema = z.string().uuid();

const uniqueIds = z.array(uuidSchema).max(MAX_REORDER_ITEMS).superRefine((ids, context) => {
  if (new Set(ids).size !== ids.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Ordered ids must be unique.' });
  }
});

export const orderedIdsRequestSchema = z.object({
  ordered_ids: uniqueIds,
}).strict();

export const habitCollectionParamsSchema = z.object({
  collectionId: uuidSchema,
}).strict();

export const goalCategoryParamsSchema = z.object({
  category: z.enum(['monthly', 'yearly', 'lifetime']),
}).strict();

export const habitWeekdayParamsSchema = z.object({
  weekday: z.preprocess(
    (value) => typeof value === 'string' && /^\d$/.test(value) ? Number(value) : value,
    z.number().int().min(0).max(6),
  ),
}).strict();

const habitOrderItemSchema = z.object({
  type: z.enum(['habit', 'collection']),
  id: uuidSchema,
}).strict();

export const habitOrderRequestSchema = z.object({
  local_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, 'local_date must be a real calendar date.'),
  ordered_items: z.array(habitOrderItemSchema).max(MAX_REORDER_ITEMS).superRefine((items, context) => {
    const keys = items.map((item) => `${item.type}:${item.id}`);
    if (new Set(keys).size !== keys.length) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: 'Ordered items must be unique.' });
    }
  }),
}).strict();

export type OrderedIdsInput = z.infer<typeof orderedIdsRequestSchema>;
export type GoalCategory = z.infer<typeof goalCategoryParamsSchema>['category'];
export type HabitOrderInput = z.infer<typeof habitOrderRequestSchema>;
