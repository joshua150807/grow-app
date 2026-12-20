import type pg from 'pg';
import { z } from 'zod';
import { requireAdminOrCeoFromProfile } from '../../auth/permissions.js';
import { createProfileRoleLookup, type ProfileRoleLookup } from '../../auth/profileRoleRepository.js';
import type { AuthUser } from '../../auth/types.js';
import { getPgPool } from '../../db/client.js';
import { callCommunityFunction } from './dbFunctions.js';
import { AppError } from '../../errors/appError.js';
import { throwCommunityDbError, type CommunityErrorContext } from './communityErrors.js';
import { uuidSchema } from './communitySchemas.js';

export const REPORT_REASONS = ['spam', 'harassment', 'hate', 'sexual', 'violence', 'self_harm', 'other'] as const;
export const REPORT_STATUSES = ['open', 'reviewed', 'actioned', 'dismissed'] as const;

export const createReportSchema = z.object({
  target_type: z.enum(['user', 'message', 'conversation', 'post', 'comment', 'story', 'note', 'challenge']),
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
  action: z.enum(['delete_message', 'suspend_user', 'lift_suspension', 'remove_content']).optional(),
  suspend_days: z.number().int().min(1).max(3650).optional(),
}).strict().refine((value) => value.action !== 'suspend_user' || value.suspend_days !== undefined, {
  message: 'suspend_days is required to suspend a user.',
  path: ['suspend_days'],
});

export type ReportTargetType = 'user' | 'message' | 'conversation' | 'post' | 'comment' | 'story' | 'note' | 'challenge';
/** B7: notes are resolved and removed like social content (backend checks, no community RPC). */
export type SocialReportTargetType = 'post' | 'comment' | 'story' | 'note' | 'challenge';
const SOCIAL_TARGET_TYPES = new Set<string>(['post', 'comment', 'story', 'note', 'challenge']);
export const isSocialReportTarget = (type: string): type is SocialReportTargetType => SOCIAL_TARGET_TYPES.has(type);

/**
 * Social content (S7) is checked and removed by the social services, not by the community
 * RPCs. resolve returns null when the reporter may not see the content or it is their own.
 */
export type SocialReportTargets = {
  resolve(reporterId: string, type: SocialReportTargetType, targetId: string): Promise<{ target_user_id: string; snapshot: Record<string, unknown> } | null>;
  remove(adminId: string, type: SocialReportTargetType, targetId: string, note: string | null): Promise<boolean>;
  previewUrls(type: SocialReportTargetType, targetId: string, snapshot: Record<string, unknown>): Promise<string[]>;
};

export const MAX_REPORTS_PER_DAY = 20;

const reportParamsSchema = z.object({ id: uuidSchema }).strict();

export type AdminReportRow = {
  id: string;
  target_type: ReportTargetType;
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
  /** Report on social content, written directly (the community RPC only knows chat targets). */
  createSocialReport(userId: string, input: z.infer<typeof createReportSchema>, target: { target_user_id: string; snapshot: Record<string, unknown> }): Promise<{ report_id: string; created: boolean }>;
  setResolutionAction(reportId: string, action: string): Promise<void>;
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

export function createReportRepository(db: Queryable | null = null): ReportRepository {
  const pool = () => db ?? getPgPool();

  return {
    async createReport(userId, input) {
      return callCommunityFunction<{ report_id: string; created: boolean }>(pool(), 'community_create_report', {
        input_reporter_id: userId,
        input_target_type: input.target_type,
        input_target_id: input.target_id,
        input_reason: input.reason,
        input_note: input.note ?? null,
      });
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

    async createSocialReport(userId, input, target) {
      const open = await pool().query<{ id: string }>(
        `select id from public.content_reports
         where reporter_id = $1 and target_type = $2 and target_id = $3 and status = 'open'`,
        [userId, input.target_type, input.target_id],
      );
      if (open.rows[0]) return { report_id: open.rows[0].id, created: false };
      const recent = await pool().query<{ count: number }>(
        `select count(*)::int as count from public.content_reports
         where reporter_id = $1 and created_at > now() - interval '1 day'`,
        [userId],
      );
      if ((recent.rows[0]?.count ?? 0) >= MAX_REPORTS_PER_DAY) {
        throw new AppError(429, 'RATE_LIMITED', 'Too many reports. Please try again later.');
      }
      const inserted = await pool().query<{ id: string }>(
        `insert into public.content_reports (reporter_id, target_type, target_id, target_user_id, reason, note, snapshot)
         values ($1, $2, $3, $4, $5, $6, $7::jsonb)
         on conflict (reporter_id, target_type, target_id) where status = 'open' do nothing
         returning id`,
        [userId, input.target_type, input.target_id, target.target_user_id, input.reason, input.note || null, JSON.stringify(target.snapshot)],
      );
      if (inserted.rows[0]) return { report_id: inserted.rows[0].id, created: true };
      const again = await pool().query<{ id: string }>(
        `select id from public.content_reports
         where reporter_id = $1 and target_type = $2 and target_id = $3 and status = 'open'`,
        [userId, input.target_type, input.target_id],
      );
      return { report_id: again.rows[0]!.id, created: false };
    },

    async setResolutionAction(reportId, action) {
      await pool().query('update public.content_reports set resolution_action = $2 where id = $1', [reportId, action]);
    },

    async reviewReport(adminId, reportId, input) {
      await callCommunityFunction(pool(), 'community_review_report', {
        input_admin_id: adminId,
        input_report_id: reportId,
        input_status: input.status,
        input_resolution_note: input.resolution_note ?? null,
        // remove_content is carried out by the social services before; the RPC only stores the status.
        input_action: input.action === 'remove_content' ? null : input.action ?? null,
        input_suspend_days: input.suspend_days ?? null,
      });
    },
  };
}

export type ReportService = {
  createReport(user: AuthUser, body: unknown): Promise<{ report: { id: string; status: 'open' }; created: boolean }>;
  listReports(user: AuthUser, query: unknown): Promise<{
    reports: AdminReportView[];
    open_count: number;
    pagination: { limit: number; page: number; has_more: boolean };
  }>;
  reviewReport(user: AuthUser, params: unknown, body: unknown): Promise<AdminReportView>;
};

/** Admin list entry; social reports carry current thumbnails of the content (S7). */
/** audio_url (B5): signed link to a reported voice message (snapshot.voice_upload_id). */
export type AdminReportView = AdminReportRow & { preview_urls: string[]; audio_url?: string | null };

const CREATE_CONTEXT: CommunityErrorContext = {
  notFound: { code: 'NOT_FOUND', message: 'The reported content was not found.' },
};
const REVIEW_CONTEXT: CommunityErrorContext = {
  notFound: { code: 'REPORT_NOT_FOUND', message: 'Report not found.' },
};

export function createReportService(
  repository: ReportRepository = createReportRepository(),
  lookupRole: ProfileRoleLookup = createProfileRoleLookup(),
  socialTargets: SocialReportTargets | null = null,
  /** B4: signed URLs of the photos a reported chat message had (snapshot.image_upload_ids). */
  messageImagePreviews: ((uploadIds: string[]) => Promise<string[]>) | null = null,
  /** B4: after a decision, photos of a recalled/removed message no other open report needs are deleted. */
  releaseMessageImages: ((messageId: string) => Promise<void>) | null = null,
): ReportService {
  async function toView(row: AdminReportRow): Promise<AdminReportView> {
    if (row.target_type === 'message') {
      const ids = Array.isArray(row.snapshot?.image_upload_ids)
        ? (row.snapshot.image_upload_ids as unknown[]).filter((id): id is string => typeof id === 'string')
        : [];
      // B6: GIFs are public GIPHY links; shown as they are (only GIPHY media hosts).
      const gifUrl = typeof row.snapshot?.gif_url === 'string' && /^https:\/\/(media\d*|i)\.giphy\.com\//.test(row.snapshot.gif_url)
        ? row.snapshot.gif_url : null;
      if (gifUrl) return { ...row, preview_urls: [gifUrl] };
      const voiceId = typeof row.snapshot?.voice_upload_id === 'string' ? row.snapshot.voice_upload_id : null;
      if (voiceId && messageImagePreviews) {
        try {
          return { ...row, preview_urls: [], audio_url: (await messageImagePreviews([voiceId]))[0] ?? null };
        } catch {
          return { ...row, preview_urls: [], audio_url: null };
        }
      }
      if (!ids.length || !messageImagePreviews) return { ...row, preview_urls: [] };
      try {
        return { ...row, preview_urls: await messageImagePreviews(ids) };
      } catch {
        return { ...row, preview_urls: [] };
      }
    }
    if (!socialTargets || !isSocialReportTarget(row.target_type)) return { ...row, preview_urls: [] };
    try {
      return { ...row, preview_urls: await socialTargets.previewUrls(row.target_type, row.target_id, row.snapshot ?? {}) };
    } catch {
      return { ...row, preview_urls: [] };
    }
  }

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
      if (isSocialReportTarget(input.target_type)) {
        const target = socialTargets ? await socialTargets.resolve(user.id, input.target_type, input.target_id) : null;
        if (!target) throw new AppError(404, 'NOT_FOUND', 'The reported content was not found.');
        const result = await repository.createSocialReport(user.id, input, target);
        return { report: { id: result.report_id, status: 'open' }, created: result.created };
      }
      const result = await guard(() => repository.createReport(user.id, input), CREATE_CONTEXT);
      return { report: { id: result.report_id, status: 'open' }, created: result.created };
    },

    async listReports(user, query) {
      await requireAdminOrCeoFromProfile(user, lookupRole);
      const input = listReportsQuerySchema.parse(query ?? {});
      const rows = await repository.listReports(input.status === 'all' ? null : input.status, input.limit + 1, input.page * input.limit);
      return {
        reports: await Promise.all(rows.slice(0, input.limit).map(toView)),
        open_count: await repository.countOpenReports(),
        pagination: { limit: input.limit, page: input.page, has_more: rows.length > input.limit },
      };
    },

    async reviewReport(user, params, body) {
      await requireAdminOrCeoFromProfile(user, lookupRole);
      const { id } = reportParamsSchema.parse(params);
      const input = reviewReportSchema.parse(body);
      if (input.action === 'remove_content') {
        const current = await repository.getReport(id);
        if (!current) throw new AppError(404, 'REPORT_NOT_FOUND', 'Report not found.');
        if (!isSocialReportTarget(current.target_type) || !socialTargets) {
          throw new AppError(400, 'BAD_REQUEST', 'Only posts, comments, stories, notes and challenges can be removed here.');
        }
        // Already gone counts as removed; the report is closed either way.
        await socialTargets.remove(user.id, current.target_type, current.target_id, input.resolution_note ?? null);
      }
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
      if (input.action === 'remove_content') await repository.setResolutionAction(id, 'remove_content');
      const report = await repository.getReport(id);
      if (!report) throw new AppError(404, 'REPORT_NOT_FOUND', 'Report not found.');
      const view = await toView(report);
      if (report.target_type === 'message' && report.status !== 'open' && releaseMessageImages) {
        await releaseMessageImages(report.target_id).catch(() => undefined);
      }
      return view;
    },
  };
}
