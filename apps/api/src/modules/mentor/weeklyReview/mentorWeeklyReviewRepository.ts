import type pg from 'pg';
import type { MentorPersona } from '../mentorPrompt.js';
import { getPgPool } from '../../../db/client.js';

/**
 * P3: storage for the weekly review. Backend-only tables (see
 * supabase/migrations/20270120150000_mentor_weekly_review.sql).
 */
export type MentorWeeklyReviewCandidate = {
  user_id: string;
  memory_enabled: boolean;
  journal_access_enabled: boolean;
  notes_access_enabled: boolean;
  /** P4e; older rows without the column read as balanced. */
  persona?: MentorPersona;
};

export type SaveMentorWeeklyReviewInput = {
  userId: string;
  weekStart: string;
  usageDate: string;
  title: string;
  content: string;
  promptVersion: string;
  provider: string;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
};

export type MentorWeeklyReviewRepository = {
  /**
   * Users with current consent, the review switched on, mentor use since
   * `activeSince` and no review row for this week yet.
   */
  listCandidates(input: {
    weekStart: string;
    activeSince: Date;
    consentVersion: string;
    limit: number;
  }): Promise<MentorWeeklyReviewCandidate[]>;
  /** Claims the review of this week; false when another run already did. */
  claim(userId: string, weekStart: string): Promise<boolean>;
  finish(userId: string, weekStart: string, status: 'skipped' | 'failed', errorCode: string): Promise<void>;
  /** Stores the review as a new conversation and marks the week done. Returns the conversation id. */
  save(input: SaveMentorWeeklyReviewInput): Promise<string>;
};

export function createMentorWeeklyReviewRepository(
  getPool: () => pg.Pool = getPgPool,
): MentorWeeklyReviewRepository {
  return {
    async listCandidates({ weekStart, activeSince, consentVersion, limit }) {
      const result = await getPool().query<MentorWeeklyReviewCandidate>(
        `select settings.user_id, settings.memory_enabled, settings.journal_access_enabled,
                settings.notes_access_enabled, settings.persona
         from public.mentor_settings settings
         where settings.consent_version = $1
           and settings.weekly_review_enabled
           and exists (
             select 1 from public.mentor_messages message
             where message.user_id = settings.user_id
               and message.role = 'user'
               and message.created_at >= $2
           )
           and not exists (
             select 1 from public.mentor_weekly_reviews review
             where review.user_id = settings.user_id and review.week_start = $3
           )
         order by settings.user_id
         limit $4`,
        [consentVersion, activeSince, weekStart, limit],
      );
      return result.rows;
    },

    async claim(userId, weekStart) {
      const result = await getPool().query(
        `insert into public.mentor_weekly_reviews (user_id, week_start)
         values ($1, $2)
         on conflict (user_id, week_start) do nothing
         returning user_id`,
        [userId, weekStart],
      );
      return (result.rowCount ?? 0) > 0;
    },

    async finish(userId, weekStart, status, errorCode) {
      await getPool().query(
        `update public.mentor_weekly_reviews
         set status = $3, error_code = $4, finished_at = now()
         where user_id = $1 and week_start = $2 and status = 'pending'`,
        [userId, weekStart, status, errorCode.slice(0, 64)],
      );
    },

    async save(input) {
      const client = await getPool().connect();
      try {
        await client.query('begin');
        const conversation = await client.query<{ id: string }>(
          `insert into public.mentor_conversations (user_id, title) values ($1, $2) returning id`,
          [input.userId, input.title],
        );
        const conversationId = conversation.rows[0].id;
        await client.query(
          `insert into public.mentor_messages (
             conversation_id, user_id, role, content, prompt_version, provider, model, input_tokens, output_tokens
           )
           values ($1, $2, 'assistant', $3, $4, $5, $6, $7, $8)`,
          [
            conversationId, input.userId, input.content, input.promptVersion,
            input.provider, input.model, input.inputTokens, input.outputTokens,
          ],
        );
        // Token costs are tracked like chat messages, but the review does not use up the daily quota.
        await client.query(
          `insert into public.mentor_usage_daily (user_id, usage_date, input_tokens, output_tokens)
           values ($1, $2, $3, $4)
           on conflict (user_id, usage_date) do update set
             input_tokens = public.mentor_usage_daily.input_tokens + excluded.input_tokens,
             output_tokens = public.mentor_usage_daily.output_tokens + excluded.output_tokens`,
          [input.userId, input.usageDate, input.inputTokens ?? 0, input.outputTokens ?? 0],
        );
        await client.query(
          `update public.mentor_weekly_reviews
           set status = 'done', conversation_id = $3, finished_at = now(), error_code = null
           where user_id = $1 and week_start = $2`,
          [input.userId, input.weekStart, conversationId],
        );
        await client.query('commit');
        return conversationId;
      } catch (error) {
        await client.query('rollback');
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
