import { z } from 'zod';
import type { AuthUser } from '../../../auth/types.js';
import { config as defaultConfig, type AppConfig } from '../../../config/index.js';
import { AppError } from '../../../errors/appError.js';
import { MENTOR_FEEDBACK_REASONS } from '../mentorSchemas.js';
import { createMentorAdminRepository, type MentorAdminRepository } from './mentorAdminRepository.js';

const ADMIN_ROLES = new Set(['admin', 'ceo']);
const ACTION_STATUSES = ['proposed', 'executing', 'executed', 'rejected', 'failed', 'expired'] as const;
const REVIEW_STATUSES = ['done', 'skipped', 'failed', 'pending'] as const;
const DAY_MS = 24 * 60 * 60 * 1000;

const overviewQuerySchema = z
  .object({ days: z.enum(['7', '30', '90']).default('30') })
  .strict();

function localDate(date: Date, timeZone: string): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export type MentorAdminServiceOptions = {
  repository?: MentorAdminRepository;
  config?: Pick<AppConfig, 'MENTOR_QUOTA_TIME_ZONE'>;
  now?: () => Date;
};

export type MentorAdminService = ReturnType<typeof createMentorAdminService>;

/**
 * P4d: KI Mentor numbers for the admin/CEO dashboard. Aggregates only: no chat content,
 * titles, memories or user ids ever leave this service.
 */
export function createMentorAdminService(options: MentorAdminServiceOptions = {}) {
  const repository = options.repository ?? createMentorAdminRepository();
  const config = options.config ?? defaultConfig;
  const now = options.now ?? (() => new Date());

  async function requireAdminOrCeo(user: AuthUser) {
    if (user.role && ADMIN_ROLES.has(user.role)) return;
    const profileRole = await repository.getProfileRole(user.id);
    if (!profileRole || !ADMIN_ROLES.has(profileRole)) {
      throw new AppError(403, 'FORBIDDEN', 'Admin or CEO access is required.');
    }
  }

  return {
    async overview(user: AuthUser, query: unknown) {
      const parsed = overviewQuerySchema.safeParse(query ?? {});
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid mentor overview query.');
      await requireAdminOrCeo(user);

      const days = Number(parsed.data.days);
      const current = now();
      const toDate = localDate(current, config.MENTOR_QUOTA_TIME_ZONE);
      const fromDate = localDate(new Date(current.getTime() - (days - 1) * DAY_MS), config.MENTOR_QUOTA_TIME_ZONE);
      const since = new Date(current.getTime() - days * DAY_MS);
      const rows = await repository.overview({ fromDate, toDate, since });

      const byDate = new Map(rows.days.map((day) => [day.date, day]));
      const series: { date: string; messages: number; active_users: number }[] = [];
      for (let offset = days - 1; offset >= 0; offset -= 1) {
        const date = localDate(new Date(current.getTime() - offset * DAY_MS), config.MENTOR_QUOTA_TIME_ZONE);
        if (series.at(-1)?.date === date) continue;
        const day = byDate.get(date);
        series.push({ date, messages: day?.messages ?? 0, active_users: day?.activeUsers ?? 0 });
      }

      const reasons = Object.fromEntries(MENTOR_FEEDBACK_REASONS.map((reason) => [reason, 0])) as Record<string, number>;
      let up = 0;
      let down = 0;
      let downWithoutReason = 0;
      for (const row of rows.feedback) {
        if (row.rating === 1) up += row.count;
        if (row.rating === -1) {
          down += row.count;
          if (row.reason && row.reason in reasons) reasons[row.reason] += row.count;
          else downWithoutReason += row.count;
        }
      }

      const actionTotals = Object.fromEntries(ACTION_STATUSES.map((status) => [status, 0])) as Record<string, number>;
      const byType = new Map<string, { type: string; total: number; executed: number }>();
      for (const row of rows.actions) {
        if (row.status in actionTotals) actionTotals[row.status] += row.count;
        const entry = byType.get(row.type) ?? { type: row.type, total: 0, executed: 0 };
        entry.total += row.count;
        if (row.status === 'executed') entry.executed += row.count;
        byType.set(row.type, entry);
      }

      const reviewTotals = Object.fromEntries(REVIEW_STATUSES.map((status) => [status, 0])) as Record<string, number>;
      for (const row of rows.weeklyReviews) {
        if (row.status in reviewTotals) reviewTotals[row.status] += row.count;
      }

      return {
        period: { days, from: fromDate, to: toDate },
        users: {
          consented: rows.consentedUsers,
          active: rows.activeUsers,
          weekly_review_enabled: rows.weeklyReviewEnabledUsers,
        },
        messages: {
          total: series.reduce((sum, day) => sum + day.messages, 0),
          per_day: series,
        },
        tokens: {
          input: rows.days.reduce((sum, day) => sum + day.inputTokens, 0),
          output: rows.days.reduce((sum, day) => sum + day.outputTokens, 0),
        },
        feedback: { up, down, reasons: { ...reasons, none: downWithoutReason } },
        actions: {
          ...actionTotals,
          by_type: [...byType.values()].sort((a, b) => b.total - a.total || a.type.localeCompare(b.type)).slice(0, 10),
        },
        weekly_reviews: reviewTotals,
        memories: { active: rows.activeMemories },
      };
    },
  };
}
