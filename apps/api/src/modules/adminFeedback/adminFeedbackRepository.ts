import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import type { AdminFeedbackCategory, AdminFeedbackCounts, AdminFeedbackView } from './adminFeedbackSchemas.js';

export type AdminFeedbackListRow = {
  username: string | null;
  feedback: Record<string, unknown>;
};

export type AdminFeedbackUpdatedRow = {
  id: string;
  admin_category: AdminFeedbackCategory;
  archived_at: string | null;
};

export type AdminFeedbackRepository = {
  getProfileRole(userId: string): Promise<string | null>;
  listFeedback(view: AdminFeedbackView, limit: number): Promise<AdminFeedbackListRow[]>;
  countFeedback(): Promise<AdminFeedbackCounts>;
  updateFeedback(
    feedbackId: string,
    changes: { category?: AdminFeedbackCategory; archived?: boolean },
  ): Promise<AdminFeedbackUpdatedRow | null>;
};

type Queryable = Pick<pg.Pool, 'query'>;

export function createAdminFeedbackRepository(db: Queryable = getPgPool()): AdminFeedbackRepository {
  return {
    async getProfileRole(userId) {
      const result = await db.query<{ role: string | null }>(
        'select role from public.profiles where id = $1',
        [userId],
      );
      return result.rows[0]?.role ?? null;
    },

    async listFeedback(view, limit) {
      // feedback predates the migrations in this repo: the row is read through to_jsonb so the
      // legacy fields (image_url, feedback_type, …) keep reaching the app's normalizer.
      const result = await db.query<AdminFeedbackListRow>(
        `select to_jsonb(f) as feedback, p.username
         from public.feedback f
         left join public.profiles p on p.id = f.user_id
         where case
           when $1 = 'archived' then f.archived_at is not null
           else f.archived_at is null and f.admin_category = $1
         end
         order by f.created_at desc nulls last
         limit $2`,
        [view, limit],
      );
      return result.rows;
    },

    async countFeedback() {
      const result = await db.query<AdminFeedbackCounts>(
        `select
           count(*) filter (where archived_at is null and admin_category = 'technical')::int as technical,
           count(*) filter (where archived_at is null and admin_category = 'design')::int as design,
           count(*) filter (where archived_at is not null)::int as archived
         from public.feedback`,
      );
      return result.rows[0] ?? { technical: 0, design: 0, archived: 0 };
    },

    async updateFeedback(feedbackId, { category, archived }) {
      // Archiving keeps the first archive time; restoring clears it. The category stays when
      // archiving, so a restored feedback returns to its tab.
      const result = await db.query<AdminFeedbackUpdatedRow>(
        `update public.feedback
         set admin_category = coalesce($2, admin_category),
             archived_at = case
               when $3::boolean is null then archived_at
               when $3::boolean then coalesce(archived_at, now())
               else null
             end
         where id = $1
         returning id::text as id, admin_category, archived_at::text as archived_at`,
        [feedbackId, category ?? null, archived ?? null],
      );
      return result.rows[0] ?? null;
    },
  };
}
