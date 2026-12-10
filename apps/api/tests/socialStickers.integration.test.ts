import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ModerationOutcome } from '../src/modules/moderation/moderationTypes.js';
import { createActivityRepository } from '../src/modules/social/activityService.js';
import { createStoryRepository } from '../src/modules/social/storyRepository.js';
import type { StoryOverlay } from '../src/modules/social/storySchemas.js';
import { createStoryStickerRepository } from '../src/modules/social/storyStickerRepository.js';
import { createPool, createUser, inRole, resetCommunityData, setupSocialDatabase, teardownCommunityDatabase } from './helpers/communityTestDb.js';

const author = '11111111-1111-4111-8111-111111111111';
const fan = '22222222-2222-4222-8222-222222222222';
const stranger = '33333333-3333-4333-8333-333333333333';
const admin = '44444444-4444-4444-8444-444444444444';
const ok: ModerationOutcome = { decision: 'approved', provider: 'openai', flagged: false, categories: [], scores: {}, error: null, attempts: 1 };
const held: ModerationOutcome = { decision: 'pending_review', provider: 'word_filter', flagged: true, categories: ['word_filter'], scores: null, error: null, attempts: 0 };

const at = { x: 0.5, y: 0.5, scale: 1, rotation: 0 };
const stickers: StoryOverlay[] = [
  { type: 'poll', question: 'Beine oder Rücken?', options: ['Beine', 'Rücken', 'Pause'], ...at },
  { type: 'question', prompt: 'Was trainierst du?', ...at },
  { type: 'time', label: '07:45', style: 'digital', ...at },
  { type: 'mention', user_id: fan, username: 'Fan', ...at },
  { type: 'drawing', strokes: [{ tool: 'neon', color: '#FF0000', width: 0.016, points: [0.1, 0.1, 0.2, 0.25] }] },
];

describe('social story stickers (PostgreSQL, S17b)', () => {
  let pool: Pool;
  let stories: ReturnType<typeof createStoryRepository>;
  let repo: ReturnType<typeof createStoryStickerRepository>;
  let activity: ReturnType<typeof createActivityRepository>;

  async function post(options: { mentionIds?: string[]; outcome?: ModerationOutcome | null } = {}) {
    const uploadId = randomUUID();
    await pool.query(
      `insert into public.social_media_uploads
         (id, owner_id, purpose, kind, object_key, content_type, declared_bytes, byte_size, status, moderation_status, ready_at, display_key, thumb_key, width, height)
       values ($1, $2, 'story', 'image', $3, 'image/jpeg', 100, 100, 'ready', 'approved', now(), $4, $5, 1080, 1920)`,
      [uploadId, author, `social/${author}/${uploadId}.jpg`, `social/${author}/${uploadId}_d.jpg`, `social/${author}/${uploadId}_t.jpg`],
    );
    const result = await stories.createStory({
      authorId: author, uploadId, overlays: stickers, overlayOutcome: options.outcome ?? null, mentionIds: options.mentionIds ?? [fan],
    });
    if (!result.ok) throw new Error('story not created');
    return result;
  }

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    stories = createStoryRepository(pool);
    repo = createStoryStickerRepository(pool);
    activity = createActivityRepository(pool);
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    for (const [id, name] of [[author, 'author'], [fan, 'Fan'], [stranger, 'stranger'], [admin, 'admin']] as const) await createUser(pool, id, name);
  });

  afterAll(async () => {
    if (!pool) return;
    try { await teardownCommunityDatabase(pool); } finally { await pool.end(); }
  });

  it('stores sticker layers and mentions with the story', async () => {
    const { storyId } = await post();
    const row = await stories.getStory(fan, storyId);
    expect(row!.overlays.map((overlay) => overlay.type)).toEqual(['poll', 'question', 'time', 'mention', 'drawing']);
    expect(row!.viewer_is_mentioned).toBe(true);
    expect((await stories.getStory(stranger, storyId))!.viewer_is_mentioned).toBe(false);
    expect(await repo.mentionIds(storyId)).toEqual([fan]);

    // A block in either direction ends the extra access.
    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [fan, author]);
    expect((await stories.getStory(fan, storyId))!.viewer_is_mentioned).toBe(false);
  });

  it('takes one vote per person and counts per option', async () => {
    const { storyId } = await post();
    expect(await repo.votePoll(storyId, fan, 2)).toBe(true);
    expect(await repo.votePoll(storyId, fan, 0)).toBe(false);
    expect(await repo.votePoll(storyId, stranger, 2)).toBe(true);
    await expect(repo.votePoll(storyId, admin, 5)).rejects.toThrow();

    const seen = await stories.getStory(fan, storyId);
    expect(seen!.my_poll_vote).toBe(2);
    expect(seen!.poll_counts).toEqual({ 2: 2 });
    expect((await stories.getStory(author, storyId))!.my_poll_vote).toBeNull();

    const voters = await repo.listPollVoters(storyId, null, 1);
    expect(voters).toHaveLength(1);
    const next = await repo.listPollVoters(storyId, { t: voters[0]!.voted_at, id: voters[0]!.id }, 5);
    expect(next.map((row) => row.id)).not.toContain(voters[0]!.id);
    expect([...voters, ...next].map((row) => row.username).sort()).toEqual(['Fan', 'stranger']);
  });

  it('keeps held answers out of the list until an admin approves them', async () => {
    const { storyId } = await post();
    const visible = await repo.addAnswer(storyId, fan, 'Beine!', ok);
    const waiting = await repo.addAnswer(storyId, stranger, 'böse', held);
    expect([visible.status, waiting.status]).toEqual(['published', 'pending_review']);

    const row = await stories.getStory(author, storyId);
    expect(row!.answer_count).toBe(1);
    expect((await stories.getStory(stranger, storyId))!.my_answer_count).toBe(1);
    expect((await repo.listAnswers(storyId, author, null, 10)).map((answer) => answer.body)).toEqual(['Beine!']);

    const queue = await repo.listAnswerQueue(10, 0);
    expect(queue).toEqual([expect.objectContaining({ id: waiting.id, body: 'böse', story_id: storyId, story_author_id: author, categories: ['word_filter'] })]);
    expect(await repo.countAnswerQueue()).toBe(1);

    expect(await repo.applyAnswerDecision(waiting.id, admin, 'approve', null)).toEqual({ author_id: stranger, story_id: storyId, story_author_id: author });
    expect(await repo.applyAnswerDecision(waiting.id, admin, 'approve', null)).toBeNull();
    expect(await repo.countAnswerQueue()).toBe(0);
    expect(await repo.listAnswers(storyId, author, null, 10)).toHaveLength(2);
    const { rows } = await pool.query(`select decision from public.moderation_checks where target_type = 'story_answer' and target_id = $1 order by created_at`, [waiting.id]);
    expect(rows.map((check) => check.decision)).toEqual(['pending_review', 'approved']);

    // Blocked people disappear from the author's list; the author can delete answers.
    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [author, stranger]);
    expect((await repo.listAnswers(storyId, author, null, 10)).map((answer) => answer.body)).toEqual(['Beine!']);
    expect(await repo.deleteAnswer(storyId, visible.id)).toBe(true);
    expect(await repo.deleteAnswer(storyId, visible.id)).toBe(false);
    await expect(repo.addAnswer(storyId, fan, 'x'.repeat(201), ok)).rejects.toThrow();
  });

  it('shows story mentions and answers in the activity', async () => {
    const { storyId } = await post();
    await repo.addAnswer(storyId, fan, 'Beine!', ok);
    await repo.addAnswer(storyId, stranger, 'böse', held);

    const fanItems = (await activity.list(fan, null, 30)).filter((row) => row.type === 'story_mention');
    expect(fanItems).toEqual([expect.objectContaining({ actor_id: author, story_id: storyId })]);
    const authorItems = (await activity.list(author, null, 30)).filter((row) => row.type === 'story_answer');
    expect(authorItems).toEqual([expect.objectContaining({ actor_id: fan, story_id: storyId, comment_body: 'Beine!' })]);

    // Held stories do not show their mentions yet.
    const pending = await post({ outcome: held });
    expect(pending.status).toBe('pending_review');
    expect((await activity.list(fan, null, 30)).filter((row) => row.type === 'story_mention')).toHaveLength(1);
  });

  it('knows close friends and deletes everything with the story', async () => {
    await pool.query('insert into public.close_friends (owner_id, friend_id) values ($1, $2)', [author, fan]);
    expect(await repo.closeFriendIds(author, [fan, stranger])).toEqual([fan]);
    expect(await repo.closeFriendIds(author, [])).toEqual([]);

    const { storyId } = await post();
    await repo.votePoll(storyId, fan, 0);
    await repo.addAnswer(storyId, fan, 'Hi', ok);
    await pool.query('delete from public.stories where id = $1', [storyId]);
    const { rows } = await pool.query(`select
      (select count(*)::int from public.story_poll_votes) as votes,
      (select count(*)::int from public.story_question_answers) as answers,
      (select count(*)::int from public.story_mentions) as mentions`);
    expect(rows[0]).toEqual({ votes: 0, answers: 0, mentions: 0 });
  });

  it('keeps the tables away from app clients', async () => {
    for (const role of ['anon', 'authenticated'] as const) {
      for (const table of ['story_poll_votes', 'story_question_answers', 'story_mentions']) {
        await expect(inRole(pool, role, fan, (client) => client.query(`select * from public.${table}`))).rejects.toThrow(/permission denied/);
      }
    }
  });

  it('stores one quiz and one slider answer per person and reads them with the story (S22b)', async () => {
    const uploadId = randomUUID();
    await pool.query(
      `insert into public.social_media_uploads
         (id, owner_id, purpose, kind, object_key, content_type, declared_bytes, byte_size, status, moderation_status, ready_at, display_key, thumb_key, width, height)
       values ($1, $2, 'story', 'image', $3, 'image/jpeg', 100, 100, 'ready', 'approved', now(), $4, $5, 1080, 1920)`,
      [uploadId, author, `social/${author}/${uploadId}.jpg`, `social/${author}/${uploadId}_d.jpg`, `social/${author}/${uploadId}_t.jpg`],
    );
    const created = await stories.createStory({
      authorId: author, uploadId, overlayOutcome: null, mentionIds: [],
      overlays: [
        { type: 'caption', text: 'Unterschrift' },
        { type: 'quiz', question: 'Q', options: ['A', 'B', 'C'], correct: 2, ...at },
        { type: 'slider', question: 'Wie hart?', emoji: '🔥', ...at },
        { type: 'link', url: 'https://example.com/', label: '', ...at },
      ],
    });
    if (!created.ok) throw new Error('story not created');
    const { storyId } = created;

    expect(await repo.respond(storyId, fan, 'quiz', 2)).toBe(true);
    expect(await repo.respond(storyId, fan, 'quiz', 0)).toBe(false);
    expect(await repo.respond(storyId, stranger, 'quiz', 1)).toBe(true);
    expect(await repo.respond(storyId, fan, 'slider', 80)).toBe(true);
    expect(await repo.respond(storyId, stranger, 'slider', 41)).toBe(true);
    await expect(repo.respond(storyId, admin, 'quiz', 4)).rejects.toThrow();
    await expect(repo.respond(storyId, admin, 'slider', 101)).rejects.toThrow();

    const seen = await stories.getStory(fan, storyId);
    expect(seen).toMatchObject({ my_quiz_answer: 2, quiz_counts: { 1: 1, 2: 1 }, my_slider_value: 80, slider_average: 61, slider_count: 2 });
    expect(seen!.overlays.map((overlay) => overlay.type)).toEqual(['caption', 'quiz', 'slider', 'link']);
    expect((await stories.getStory(admin, storyId))).toMatchObject({ my_quiz_answer: null, my_slider_value: null });
    expect((await repo.listResponses(storyId, 'slider', null, 10)).map((row) => [row.username, row.value])).toEqual([['stranger', 41], ['Fan', 80]]);

    for (const role of ['anon', 'authenticated'] as const) {
      await expect(inRole(pool, role, fan, (client) => client.query('select * from public.story_sticker_responses'))).rejects.toThrow(/permission denied/);
    }
    await pool.query('delete from public.stories where id = $1', [storyId]);
    expect((await pool.query('select count(*)::int as n from public.story_sticker_responses')).rows[0].n).toBe(0);
  });

  it('rollback removes the tables and sticker layers and allows re-applying', async () => {
    const { storyId } = await post();
    await repo.addAnswer(storyId, stranger, 'böse', held);
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_sticker_responses.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_stickers.sql', import.meta.url), 'utf8'));
    const { rows } = await pool.query(`select
      to_regclass('public.story_poll_votes') as votes, to_regclass('public.story_question_answers') as answers,
      to_regclass('public.story_mentions') as mentions,
      (select count(*)::int from public.moderation_checks where target_type = 'story_answer') as checks,
      (select overlays from public.stories where id = $1) as overlays`, [storyId]);
    expect(rows[0]).toEqual({ votes: null, answers: null, mentions: null, checks: 0, overlays: [] });
    await expect(pool.query(
      `insert into public.moderation_checks (target_type, target_id, provider, decision) values ('story_answer', $1, 'admin', 'approved')`, [storyId],
    )).rejects.toThrow();

    await pool.query(await readFile(new URL('../../../supabase/migrations/20261216120000_social_story_stickers.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261217120000_social_story_sticker_responses.sql', import.meta.url), 'utf8'));
    expect(await repo.mentionIds(storyId)).toEqual([]);
  });
});
