import { z } from 'zod';

export const ADMIN_FEEDBACK_CATEGORIES = ['technical', 'design'] as const;
export const ADMIN_FEEDBACK_VIEWS = [...ADMIN_FEEDBACK_CATEGORIES, 'archived'] as const;
export const ADMIN_FEEDBACK_DEFAULT_LIMIT = 100;
export const ADMIN_FEEDBACK_MAX_LIMIT = 200;

export type AdminFeedbackCategory = (typeof ADMIN_FEEDBACK_CATEGORIES)[number];
export type AdminFeedbackView = (typeof ADMIN_FEEDBACK_VIEWS)[number];

export const adminFeedbackListQuerySchema = z
  .object({
    view: z.enum(ADMIN_FEEDBACK_VIEWS).default('technical'),
    limit: z.coerce.number().int().min(1).max(ADMIN_FEEDBACK_MAX_LIMIT).default(ADMIN_FEEDBACK_DEFAULT_LIMIT),
  })
  .strict();

export const adminFeedbackParamsSchema = z.object({ feedbackId: z.string().uuid() }).strict();

export const adminFeedbackUpdateSchema = z
  .object({
    category: z.enum(ADMIN_FEEDBACK_CATEGORIES).optional(),
    archived: z.boolean().optional(),
  })
  .strict()
  .refine((value) => value.category !== undefined || value.archived !== undefined, {
    message: 'category or archived is required.',
  });

export const adminFeedbackCountsSchema = z.object({
  technical: z.number().int().nonnegative(),
  design: z.number().int().nonnegative(),
  archived: z.number().int().nonnegative(),
});

// Same envelope as the legacy get_admin_feedback_list RPC ({ username, feedback: row }), so the
// app's existing normalizer reads both. The row is the whole feedback record (admin-only).
export const adminFeedbackListResponseSchema = z.object({
  view: z.enum(ADMIN_FEEDBACK_VIEWS),
  items: z.array(z.object({
    username: z.string().nullable(),
    feedback: z.record(z.string(), z.unknown()),
  })),
  counts: adminFeedbackCountsSchema,
});

export const adminFeedbackUpdateResponseSchema = z.object({
  feedback: z.object({
    id: z.string(),
    admin_category: z.enum(ADMIN_FEEDBACK_CATEGORIES),
    archived_at: z.string().nullable(),
  }),
});

export type AdminFeedbackCounts = z.infer<typeof adminFeedbackCountsSchema>;
export type AdminFeedbackListResponse = z.infer<typeof adminFeedbackListResponseSchema>;
export type AdminFeedbackUpdateResponse = z.infer<typeof adminFeedbackUpdateResponseSchema>;
