import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import {
  adminFeedbackListQuerySchema,
  adminFeedbackListResponseSchema,
  adminFeedbackParamsSchema,
  adminFeedbackUpdateResponseSchema,
  adminFeedbackUpdateSchema,
  type AdminFeedbackListResponse,
  type AdminFeedbackUpdateResponse,
} from './adminFeedbackSchemas.js';
import { createAdminFeedbackRepository, type AdminFeedbackRepository } from './adminFeedbackRepository.js';

const ADMIN_ROLES = new Set(['admin', 'ceo']);

export type AdminFeedbackService = {
  list(user: AuthUser, query: unknown): Promise<AdminFeedbackListResponse>;
  update(user: AuthUser, params: unknown, body: unknown): Promise<AdminFeedbackUpdateResponse>;
};

function parse<T>(schema: { safeParse(value: unknown): { success: true; data: T } | { success: false } }, value: unknown, message: string): T {
  const parsed = schema.safeParse(value ?? {});
  if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', message);
  return parsed.data;
}

export function createAdminFeedbackService(
  repository: AdminFeedbackRepository = createAdminFeedbackRepository(),
): AdminFeedbackService {
  // Same rule as the other admin endpoints: token role claim or profiles.role admin/ceo.
  async function requireAdminOrCeo(user: AuthUser) {
    if (user.role && ADMIN_ROLES.has(user.role)) return;
    const profileRole = await repository.getProfileRole(user.id);
    if (!profileRole || !ADMIN_ROLES.has(profileRole)) {
      throw new AppError(403, 'FORBIDDEN', 'Admin or CEO access is required.');
    }
  }

  return {
    async list(user, query) {
      const { view, limit } = parse(adminFeedbackListQuerySchema, query, 'Invalid feedback list query.');
      await requireAdminOrCeo(user);
      const [rows, counts] = await Promise.all([repository.listFeedback(view, limit), repository.countFeedback()]);
      return adminFeedbackListResponseSchema.parse({
        view,
        items: rows.map((row) => ({ username: row.username ?? null, feedback: row.feedback ?? {} })),
        counts,
      });
    },

    async update(user, params, body) {
      const { feedbackId } = parse(adminFeedbackParamsSchema, params, 'Invalid feedback id.');
      const changes = parse(adminFeedbackUpdateSchema, body, 'Invalid feedback update.');
      await requireAdminOrCeo(user);
      const updated = await repository.updateFeedback(feedbackId, changes);
      if (!updated) throw new AppError(404, 'FEEDBACK_NOT_FOUND', 'Feedback not found.');
      return adminFeedbackUpdateResponseSchema.parse({ feedback: updated });
    },
  };
}
