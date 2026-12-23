import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import type {
  CreatorApplicationDecisionInput,
  CreatorApplicationInput,
  CreatorApplicationStatusInput,
} from './creatorSchemas.js';

export type CreatorApplicationStatus =
  | 'pending'
  | 'requested'
  | 'approved'
  | 'rejected'
  | 'suspended';

export type CreatorApplicationRow = {
  id: string;
  user_id: string;
  motivation: string;
  experience?: string | null;
  content_focus?: string | null;
  social_links?: string[] | null;
  status: CreatorApplicationStatus | string;
  rejection_reason?: string | null;
  confirmed_adult?: boolean | null;
  terms_version?: string | null;
  reviewed_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  /** Admin list only. */
  username?: string | null;
};

export type CreatorStatusRow = {
  user_id: string;
  status: 'approved' | 'suspended' | string;
};

export type CreateCreatorApplicationInput = CreatorApplicationInput & {
  status: CreatorApplicationStatus;
};

export type CreatorRepository = {
  getCreatorApplicationById(applicationId: string): Promise<CreatorApplicationRow | null>;
  getLatestCreatorApplicationByUserId(userId: string): Promise<CreatorApplicationRow | null>;
  /** Creator status (approved or suspended); null for users who are not creators. */
  getCreatorByUserId(userId: string): Promise<CreatorStatusRow | null>;
  listCreatorApplications(input: {
    status?: CreatorApplicationStatusInput;
    limit: number;
    page: number;
  }): Promise<{
    applications: CreatorApplicationRow[];
    hasMore: boolean;
  }>;
  createCreatorApplicationForUser(
    userId: string,
    input: CreateCreatorApplicationInput,
  ): Promise<CreatorApplicationRow>;
  /** Runs review_creator_application and writes creator_admin_actions in one transaction. */
  updateCreatorApplicationDecision(
    applicationId: string,
    input: CreatorApplicationDecisionInput & { reviewerId: string },
  ): Promise<CreatorApplicationRow>;
};

type Queryable = Pick<pg.Pool, 'query' | 'connect'>;

const COLUMNS = `application.id, application.user_id, application.motivation, application.experience,
  application.content_focus, application.social_links, application.status, application.rejection_reason,
  application.confirmed_adult, application.terms_version, application.reviewed_at::text as reviewed_at,
  application.created_at::text as created_at, application.updated_at::text as updated_at`;

/**
 * creator_applications over Postgres (getPgPool), like the other backend tables. The review keeps
 * the atomic RPC public.review_creator_application from the Creator-System V1 migration.
 */
export function createCreatorRepository(db: Queryable | null = null): CreatorRepository {
  const pool = () => db ?? getPgPool();

  return {
    async getCreatorApplicationById(applicationId) {
      const result = await pool().query<CreatorApplicationRow>(
        `select ${COLUMNS} from public.creator_applications as application where application.id = $1`,
        [applicationId],
      );
      return result.rows[0] ?? null;
    },

    async getLatestCreatorApplicationByUserId(userId) {
      const result = await pool().query<CreatorApplicationRow>(
        `select ${COLUMNS} from public.creator_applications as application
         where application.user_id = $1
         order by application.created_at desc, application.id desc
         limit 1`,
        [userId],
      );
      return result.rows[0] ?? null;
    },

    async getCreatorByUserId(userId) {
      const result = await pool().query<CreatorStatusRow>(
        'select user_id, status from public.creators where user_id = $1',
        [userId],
      );
      return result.rows[0] ?? null;
    },

    async listCreatorApplications(input) {
      const result = await pool().query<CreatorApplicationRow>(
        `select ${COLUMNS}, profile.username
         from public.creator_applications as application
         left join public.profiles as profile on profile.id = application.user_id
         where ($1::text is null or application.status = $1)
         order by application.created_at desc, application.id desc
         limit $2 offset $3`,
        [input.status ?? null, input.limit + 1, input.page * input.limit],
      );
      return {
        applications: result.rows.slice(0, input.limit),
        hasMore: result.rows.length > input.limit,
      };
    },

    async createCreatorApplicationForUser(userId, input) {
      const result = await pool().query<CreatorApplicationRow>(
        `insert into public.creator_applications as application
           (user_id, motivation, experience, content_focus, social_links, status,
            confirmed_adult, terms_version, terms_accepted_at)
         values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, now())
         returning ${COLUMNS}`,
        [
          userId,
          input.motivation,
          input.experience ?? null,
          input.content_focus ?? null,
          input.social_links ? JSON.stringify(input.social_links) : null,
          input.status,
          input.confirmed_adult,
          input.terms_version,
        ],
      );
      return result.rows[0]!;
    },

    async updateCreatorApplicationDecision(applicationId, input) {
      const client = await pool().connect();
      try {
        await client.query('begin');
        await client.query(
          'select 1 from public.review_creator_application($1, $2, $3, $4)',
          [applicationId, input.decision, input.rejection_reason ?? null, input.reviewerId],
        );
        const result = await client.query<CreatorApplicationRow>(
          `select ${COLUMNS} from public.creator_applications as application where application.id = $1`,
          [applicationId],
        );
        const row = result.rows[0]!;
        await client.query(
          `insert into public.creator_admin_actions (actor_id, action, target_type, target_id, creator_id, note)
           values ($1, $2, 'application', $3, $4, $5)`,
          [
            input.reviewerId,
            input.decision === 'approved' ? 'application_approved' : 'application_rejected',
            row.id,
            row.user_id,
            input.rejection_reason ?? null,
          ],
        );
        await client.query('commit');
        return row;
      } catch (error) {
        await client.query('rollback').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
