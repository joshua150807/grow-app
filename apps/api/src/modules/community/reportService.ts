import type { SupabaseClient } from '@supabase/supabase-js';
import type pg from 'pg';
import { z } from 'zod';
import { requireAdminOrCeoFromProfile } from '../../auth/permissions.js';
import { createProfileRoleLookup, type ProfileRoleLookup } from '../../auth/profileRoleRepository.js';
import type { AuthUser } from '../../auth/types.js';
import { getPgPool } from '../../db/client.js';
import { AppError } from '../../errors/appError.js';
import { getSupabaseAdminClient } from '../../integrations/supabase/adminClient.js';
import { throwCommunityDbError, type CommunityErrorContext } from './communityErrors.js';
import { uuidSchema } from './communitySchemas.js';

export const REPORT_REASONS = ['spam', 'harassment', 'hate', 'sexual', 'violence', 'self_harm', 'other'] as const;
export const REPORT_STATUSES = ['open', 'reviewed', 'actioned', 'dismissed'] as const;

export const createReportSchema = z.object({
  target_type: z.enum(['user', 'message', 'conversation']),
  target_id: uuidSchema,
  reason: z.enum(REPORT_REASONS),
  note: z.string().trim().max(1000).optional(),
}).strict();

export const listReportsQuerySchema = z.object({
  status: z.enum([...REPORT_STATUSES, 'all']).default('open'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  page: z.coerce.number().int().min(0).default(0),
}).strict();

export const reviewReportSchema = z.object({
  status: z.enum(['reviewed', 'actioned', 'dismissed']),
  resolution_note: z.string().trim().max(1000).optional(),
  action: z.enum(['delete_message', 'suspend_user', 'lift_suspension']).optional(),
  suspend_days: z.number().int().min(1).max(3650).optional(),
}).strict().refine((value) => value.action !== 'suspend_user' || value.suspend_days !== undefined, {
  message: 'suspend_days is required to suspend a user.',
  path: ['suspend_days'],
});

const reportParamsSchema = z.object({ id: uuidSchema }).strict();

export type AdminReportRow = {
  id: string;
  target_type: 'user' | 'message' | 'conversation';
  target_id: string;
  reason: (typeof REPORT_REASONS)[number];
  note: string | null;
  snapshot: Record<string, unknown>;
  status: (typeof REPORT_STATUSES)[number];
  created_at: string;
  reviewed_at: string | null;
  resolution_note: string | null;
  resolution_action: string | null;
  reporter_id: string | null;
  reporter_username: string | null;
  target_user_id: string | null;
  target_user_username: string | null;
  target_user_open_reports: number;
  target_user_suspended_until: string | null;
};

export type ReportRepository = {
  createReport(userId: string, input: z.infer<typeof createReportSchema>): Promise<{ report_id: string; created: boolean }>;
  listReports(status: string | null, limit: number, offset: number): Promise<AdminReportRow[]>;
  countOpenReports(): Promise<number>;
  getReport(reportId: string): Promise<AdminReportRow | null>;
  reviewReport(adminId: string, reportId: string, input: z.infer<typeof reviewReportSchema>): Promise<void>;
};

type Queryable = Pick<pg.Pool, 'query'>;

const REPORT_SELECT = `
  select
    report.id,
    report.target_type,
    report.target_id,
    report.reason,
    report.note,
    report.snapshot,
    report.status,
    report.created_at::text as created_at,
    report.reviewed_at::text as reviewed_at,
    report.resolution_note,
    report.resolution_action,
    report.reporter_id,
    reporter.username as reporter_username,
    report.target_user_id,
    target_user.username as target_user_username,
    (
      select count(*)::int from public.content_reports as other
      where other.target_user_id = report.target_user_id and other.status = 'open'
    ) as target_user_open_reports,
    (
      select suspension.suspended_until::text from public.community_suspensions as suspension
      where suspension.user_id = report.target_user_id and suspension.suspended_until > now()
    ) as target_user_suspended_until
  from public.content_reports as report
  left join public.profiles as reporter on reporter.id = report.reporter_id
  left join public.profiles as target_user on target_user.id = report.target_user_id`;

export function createReportRepository(db: Queryable | null = null, supabase: SupabaseClient | null = null): ReportRepository {
  const pool = () => db ?? getPgPool();
  const admin = () => supabase ?? getSupabaseAdminClient();

  return {
    async createReport(userId, input) {
      const { data, error } = await admin().rpc('community_create_report', {
        input_reporter_id: userId,
        input_target_type: input.target_type,
        input_target_id: input.target_id,
        input_reason: input.reason,
        input_note: input.note ?? null,
      });
      if (error) throw error;
      return data as { report_id: string; created: boolean };
    },

    async listReports(status, limit, offset) {
      const result = await pool().query<AdminReportRow>(`
        ${REPORT_SELECT}
        where ($1::text is null or report.status = $1)
        order by report.created_at desc, report.id desc
        limit $2 offset $3
      `, [status, limit, offset]);
      return result.rows;
    },

    async countOpenReports() {
      const result = await pool().query<{ count: number }>(`select count(*)::int as count from public.content_reports where status = 'open'`);
      return result.rows[0]?.count ?? 0;
    },

    async getReport(reportId) {
      const result = await pool().query<AdminReportRow>(`${REPORT_SELECT} where report.id = $1`, [reportId]);
      return result.rows[0] ?? null;
    },

    async reviewReport(adminId, reportId, input) {
      const { error } = await admin().rpc('community_review_report', {
        input_admin_id: adminId,
        input_report_id: reportId,
        input_status: input.status,
        input_resolution_note: input.resolution_note ?? null,
        input_action: input.action ?? null,
        input_suspend_days: input.suspend_days ?? null,
      });
      if (error) throw error;
    },
  };
}

export type ReportService = {
  createReport(user: AuthUser, body: unknown): Promise<{ report: { id: string; status: 'open' }; created: boolean }>;
  listReports(user: AuthUser, query: unknown): Promise<{
    reports: AdminReportRow[];
    open_count: number;
    pagination: { limit: number; page: number; has_more: boolean };
  }>;
  reviewReport(user: AuthUser, params: unknown, body: unknown): Promise<AdminReportRow>;
};

const CREATE_CONTEXT: CommunityErrorContext = {
  notFound: { code: 'NOT_FOUND', message: 'The reported content was not found.' },
};
const REVIEW_CONTEXT: CommunityErrorContext = {
  notFound: { code: 'REPORT_NOT_FOUND', message: 'Report not found.' },
};

export function createReportService(
  repository: ReportRepository = createReportRepository(),
  lookupRole: ProfileRoleLookup = createProfileRoleLookup(),
): ReportService {
  async function guard<T>(operation: () => Promise<T>, context: CommunityErrorContext): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      throwCommunityDbError(error, context);
    }
  }

  return {
    async createReport(user, body) {
      const input = createReportSchema.parse(body);
      const result = await guard(() => repository.createReport(user.id, input), CREATE_CONTEXT);
      return { report: { id: result.report_id, status: 'open' }, created: result.created };
    },

    async listReports(user, query) {
      await requireAdminOrCeoFromProfile(user, lookupRole);
      const input = listReportsQuerySchema.parse(query ?? {});
      const rows = await repository.listReports(input.status === 'all' ? null : input.status, input.limit + 1, input.page * input.limit);
      return {
        reports: rows.slice(0, input.limit),
        open_count: await repository.countOpenReports(),
        pagination: { limit: input.limit, page: input.page, has_more: rows.length > input.limit },
      };
    },

    async reviewReport(user, params, body) {
      await requireAdminOrCeoFromProfile(user, lookupRole);
      const { id } = reportParamsSchema.parse(params);
      const input = reviewReportSchema.parse(body);
      await guard(async () => {
        try {
          await repository.reviewReport(user.id, id, input);
        } catch (error) {
          // The RPC re-checks the role; GRFOR here means "not an admin", not "not the group owner".
          if ((error as { code?: unknown })?.code === 'GRFOR') {
            throw new AppError(403, 'FORBIDDEN', 'Admin or CEO access is required.');
          }
          throw error;
        }
      }, REVIEW_CONTEXT);
      const report = await repository.getReport(id);
      if (!report) throw new AppError(404, 'REPORT_NOT_FOUND', 'Report not found.');
      return report;
    },
  };
}
