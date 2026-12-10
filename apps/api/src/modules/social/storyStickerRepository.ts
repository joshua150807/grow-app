import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import type { KeysetCursor } from '../community/cursor.js';
import type { ModerationOutcome } from '../moderation/moderationTypes.js';

type Queryable = Pick<pg.Pool, 'query' | 'connect'>;

export type PollVoterRow = { id: string; username: string; avatar_path: string | null; option: number; voted_at: string };
export type AnswerRow = { id: string; body: string; author_id: string; author_username: string; author_avatar_path: string | null; created_at: string };
export type AnswerQueueRow = AnswerRow & { story_id: string; story_author_id: string; categories: string[] | null };
export type AnswerStatus = 'published' | 'pending_review';
export type ResponderRow = { id: string; username: string; avatar_path: string | null; value: number; answered_at: string };

/** S17b: poll votes, question answers and story mentions. All tables are backend-only. */
export type StoryStickerRepository = {
  /** True when the vote is new; a second vote is refused (votes cannot be changed). */
  votePoll(storyId: string, voterId: string, option: number): Promise<boolean>;
  listPollVoters(storyId: string, cursor: KeysetCursor | null, limit: number): Promise<PollVoterRow[]>;
  /** S22b: quiz or slider answer; true when new (answers cannot be changed). */
  respond(storyId: string, voterId: string, sticker: 'quiz' | 'slider', value: number): Promise<boolean>;
  listResponses(storyId: string, sticker: 'quiz' | 'slider', cursor: KeysetCursor | null, limit: number): Promise<ResponderRow[]>;
  addAnswer(storyId: string, authorId: string, body: string, outcome: ModerationOutcome): Promise<{ id: string; status: AnswerStatus }>;
  /** Published answers, newest first, without people the story's author ($viewer) blocked or is blocked by. */
  listAnswers(storyId: string, viewerId: string, cursor: KeysetCursor | null, limit: number): Promise<AnswerRow[]>;
  deleteAnswer(storyId: string, answerId: string): Promise<boolean>;
  listAnswerQueue(limit: number, offset: number): Promise<AnswerQueueRow[]>;
  countAnswerQueue(): Promise<number>;
  /** Admin decision on a held answer; null when it is no longer waiting. */
  applyAnswerDecision(answerId: string, adminId: string, action: 'approve' | 'remove', note: string | null): Promise<{ author_id: string; story_id: string; story_author_id: string } | null>;
  mentionIds(storyId: string): Promise<string[]>;
  /** Which of these people are on the owner's close friends list. */
  closeFriendIds(ownerId: string, ids: string[]): Promise<string[]>;
};

async function inTransaction<T>(db: Queryable, operation: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('begin');
    const result = await operation(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

function logAnswerCheck(
  client: Pick<pg.PoolClient, 'query'>,
  input: {
    answerId: string; userId: string; provider: string; decision: string; flagged?: boolean; categories?: string[];
    scores?: Record<string, number> | null; error?: string | null; attempts?: number; reviewerId?: string | null; note?: string | null;
  },
) {
  return client.query(
    `insert into public.moderation_checks (target_type, target_id, user_id, provider, decision, flagged, categories, scores, error, attempts, reviewer_id, note)
     values ('story_answer', $1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11)`,
    [
      input.answerId, input.userId, input.provider, input.decision, input.flagged ?? false, JSON.stringify(input.categories ?? []),
      input.scores ? JSON.stringify(input.scores) : null, input.error ?? null, input.attempts ?? 0, input.reviewerId ?? null, input.note ?? null,
    ],
  );
}

const ANSWER_SELECT = `
  select answer.id, answer.body, answer.author_id, author.username as author_username,
         author.avatar_path as author_avatar_path, answer.created_at::text as created_at
    from public.story_question_answers as answer
    join public.profiles as author on author.id = answer.author_id
`;

export function createStoryStickerRepository(db: Queryable | null = null): StoryStickerRepository {
  const pool = () => db ?? getPgPool();

  return {
    async votePoll(storyId, voterId, option) {
      const result = await pool().query(
        `insert into public.story_poll_votes (story_id, voter_id, option) values ($1, $2, $3) on conflict do nothing`,
        [storyId, voterId, option],
      );
      return (result.rowCount ?? 0) > 0;
    },

    async listPollVoters(storyId, cursor, limit) {
      const result = await pool().query<PollVoterRow>(
        `select profile.id, profile.username, profile.avatar_path, vote.option::int as option, vote.created_at::text as voted_at
           from public.story_poll_votes as vote
           join public.profiles as profile on profile.id = vote.voter_id
          where vote.story_id = $1
            and ($2::timestamptz is null or (vote.created_at, profile.id) < ($2::timestamptz, $3::uuid))
          order by vote.created_at desc, profile.id desc
          limit $4`,
        [storyId, cursor?.t ?? null, cursor?.id ?? null, limit],
      );
      return result.rows;
    },

    async respond(storyId, voterId, sticker, value) {
      const result = await pool().query(
        `insert into public.story_sticker_responses (story_id, voter_id, sticker, value) values ($1, $2, $3, $4) on conflict do nothing`,
        [storyId, voterId, sticker, value],
      );
      return (result.rowCount ?? 0) > 0;
    },

    async listResponses(storyId, sticker, cursor, limit) {
      const result = await pool().query<ResponderRow>(
        `select profile.id, profile.username, profile.avatar_path, response.value::int as value, response.created_at::text as answered_at
           from public.story_sticker_responses as response
           join public.profiles as profile on profile.id = response.voter_id
          where response.story_id = $1 and response.sticker = $2
            and ($3::timestamptz is null or (response.created_at, profile.id) < ($3::timestamptz, $4::uuid))
          order by response.created_at desc, profile.id desc
          limit $5`,
        [storyId, sticker, cursor?.t ?? null, cursor?.id ?? null, limit],
      );
      return result.rows;
    },

    addAnswer(storyId, authorId, body, outcome) {
      return inTransaction(pool(), async (client) => {
        const status: AnswerStatus = outcome.decision === 'approved' ? 'published' : 'pending_review';
        const inserted = await client.query<{ id: string }>(
          `insert into public.story_question_answers (story_id, author_id, body, status) values ($1, $2, $3, $4) returning id`,
          [storyId, authorId, body, status],
        );
        const id = inserted.rows[0]!.id;
        await logAnswerCheck(client, {
          answerId: id, userId: authorId, provider: outcome.provider, decision: outcome.decision, flagged: outcome.flagged,
          categories: outcome.categories, scores: outcome.scores, error: outcome.error, attempts: outcome.attempts,
        });
        return { id, status };
      });
    },

    async listAnswers(storyId, viewerId, cursor, limit) {
      const result = await pool().query<AnswerRow>(
        `${ANSWER_SELECT}
          where answer.story_id = $1 and answer.status = 'published'
            and not exists (
              select 1 from public.user_blocks as block
              where (block.blocker_id = $2 and block.blocked_id = answer.author_id)
                 or (block.blocker_id = answer.author_id and block.blocked_id = $2)
            )
            and ($3::timestamptz is null or (answer.created_at, answer.id) < ($3::timestamptz, $4::uuid))
          order by answer.created_at desc, answer.id desc
          limit $5`,
        [storyId, viewerId, cursor?.t ?? null, cursor?.id ?? null, limit],
      );
      return result.rows;
    },

    async deleteAnswer(storyId, answerId) {
      const result = await pool().query(
        `delete from public.story_question_answers where id = $1 and story_id = $2`,
        [answerId, storyId],
      );
      return (result.rowCount ?? 0) > 0;
    },

    async listAnswerQueue(limit, offset) {
      const result = await pool().query<AnswerQueueRow>(
        `select q.*, (select array(
                  select distinct category from public.moderation_checks as check_row,
                    jsonb_array_elements_text(check_row.categories) as category
                  where check_row.target_type = 'story_answer' and check_row.target_id = q.id and check_row.provider <> 'admin'
                )) as categories
           from (
             select answer.id, answer.body, answer.author_id, author.username as author_username,
                    author.avatar_path as author_avatar_path, answer.created_at::text as created_at,
                    answer.story_id, story.author_id as story_author_id
               from public.story_question_answers as answer
               join public.profiles as author on author.id = answer.author_id
               join public.stories as story on story.id = answer.story_id
              where answer.status = 'pending_review' and story.status <> 'removed'
              order by answer.created_at asc
              limit $1 offset $2
           ) as q
          order by q.created_at asc`,
        [limit, offset],
      );
      return result.rows;
    },

    async countAnswerQueue() {
      const result = await pool().query<{ count: number }>(
        `select count(*)::int as count
           from public.story_question_answers as answer
           join public.stories as story on story.id = answer.story_id
          where answer.status = 'pending_review' and story.status <> 'removed'`,
      );
      return result.rows[0]?.count ?? 0;
    },

    applyAnswerDecision(answerId, adminId, action, note) {
      return inTransaction(pool(), async (client) => {
        const locked = await client.query<{ author_id: string; story_id: string; story_author_id: string }>(
          `select answer.author_id, answer.story_id, story.author_id as story_author_id
             from public.story_question_answers as answer
             join public.stories as story on story.id = answer.story_id
            where answer.id = $1 and answer.status = 'pending_review'
            for update of answer`,
          [answerId],
        );
        const answer = locked.rows[0];
        if (!answer) return null;
        await client.query(
          `update public.story_question_answers set status = $2 where id = $1`,
          [answerId, action === 'approve' ? 'published' : 'removed'],
        );
        await logAnswerCheck(client, {
          answerId, userId: answer.author_id, provider: 'admin', decision: action === 'approve' ? 'approved' : 'removed',
          reviewerId: adminId, note,
        });
        return answer;
      });
    },

    async mentionIds(storyId) {
      const result = await pool().query<{ user_id: string }>(
        `select user_id from public.story_mentions where story_id = $1 order by created_at, user_id`,
        [storyId],
      );
      return result.rows.map((row) => row.user_id);
    },

    async closeFriendIds(ownerId, ids) {
      if (ids.length === 0) return [];
      const result = await pool().query<{ friend_id: string }>(
        `select friend_id from public.close_friends where owner_id = $1 and friend_id = any($2::uuid[])`,
        [ownerId, ids],
      );
      return result.rows.map((row) => row.friend_id);
    },
  };
}
