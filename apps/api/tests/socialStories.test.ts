import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { CommunityNotifier } from '../src/modules/community/communityNotifier.js';
import type { ConversationRepository } from '../src/modules/community/conversationRepository.js';
import type { MediaStorage } from '../src/modules/media/r2Storage.js';
import type { ModerationService } from '../src/modules/moderation/moderationService.js';
import type { ModerationOutcome } from '../src/modules/moderation/moderationTypes.js';
import type { FollowRepository, SocialProfileRow } from '../src/modules/social/followRepository.js';
import type { StoryRepository, StoryRow } from '../src/modules/social/storyRepository.js';
import { createStoryService, overlayText, pollCounts } from '../src/modules/social/storyService.js';
import type { StoryStickerRepository } from '../src/modules/social/storyStickerRepository.js';
import type { TagCandidateRow, TagRepository } from '../src/modules/social/tagRepository.js';
import { isStoryReaction } from '../src/modules/social/storySchemas.js';
import type { MusicService } from '../src/modules/music/musicService.js';
import { AppError } from '../src/errors/appError.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const authorId = '22222222-2222-4222-8222-222222222222';
const admin = { id: '33333333-3333-4333-8333-333333333333', email: null, role: 'authenticated' };
const storyId = '44444444-4444-4444-8444-444444444444';
const uploadId = '55555555-5555-4555-8555-555555555555';
const highlightId = '66666666-6666-4666-8666-666666666666';
const conversationId = '77777777-7777-4777-8777-777777777777';
const verify: AuthTokenVerifier = async (token) => (token === 'me' ? me : token === 'admin' ? admin : null);
const headers = { authorization: 'Bearer me' };
const adminHeaders = { authorization: 'Bearer admin' };

const approved: ModerationOutcome = { decision: 'approved', provider: 'openai', flagged: false, categories: [], scores: {}, error: null, attempts: 1 };
const held: ModerationOutcome = { decision: 'pending_review', provider: 'word_filter', flagged: true, categories: ['word_filter'], scores: null, error: null, attempts: 0 };

function storyRow(overrides: Partial<StoryRow> = {}): StoryRow {
  return {
    id: storyId,
    author_id: authorId,
    author_username: 'bravo',
    author_avatar_path: null,
    overlays: [{ type: 'text', text: 'Push day', color: '#FFFFFF', background: 'none', font: 'classic', x: 0.5, y: 0.5, scale: 1, rotation: 0 }],
    status: 'published',
    created_at: '2026-12-11 10:00:00+00',
    expires_at: '2026-12-12 10:00:00+00',
    is_active: true,
    seen_by_me: false,
    view_count: 3,
    liked_by_me: false,
    like_count: 2,
    kind: 'image',
    object_key: 'social/s.jpg',
    display_key: 'social/s_d.jpg',
    thumb_key: 'social/s_t.jpg',
    poster_key: null,
    duration_ms: null,
    width: 1080,
    height: 1920,
    ...overrides,
  };
}

function profile(overrides: Partial<SocialProfileRow> = {}): SocialProfileRow {
  return {
    id: authorId, username: 'bravo', avatar_path: null, bio: null, is_private: false, blocked_by_me: false,
    follow_status: null, follows_you_status: null, friendship_status: null, friendship_requester_id: null,
    followers_count: 0, following_count: 0, posts_count: 1, ...overrides,
  };
}

function repository(overrides: Partial<StoryRepository> = {}): StoryRepository {
  return {
    assertCanAct: vi.fn(async () => undefined),
    countRecentStories: vi.fn(async () => 0),
    createStory: vi.fn(async () => ({ ok: true as const, storyId, status: 'published' as const })),
    getStory: vi.fn(async () => storyRow()),
    listActiveStories: vi.fn(async () => [storyRow()]),
    listTray: vi.fn(async () => []),
    recordView: vi.fn(async () => undefined),
    like: vi.fn(async () => true),
    unlike: vi.fn(async () => undefined),
    getStories: vi.fn(async () => [storyRow()]),
    listViewers: vi.fn(async () => []),
    listArchive: vi.fn(async () => []),
    deleteStory: vi.fn(async () => ({ object_key: 'social/s.jpg', display_key: 'social/s_d.jpg', thumb_key: 'social/s_t.jpg' })),
    listHighlights: vi.fn(async () => []),
    getHighlight: vi.fn(async () => null),
    listHighlightStories: vi.fn(async () => []),
    countHighlights: vi.fn(async () => 0),
    createHighlight: vi.fn(async () => highlightId),
    updateHighlight: vi.fn(async () => true),
    deleteHighlight: vi.fn(async () => true),
    listQueue: vi.fn(async () => []),
    countQueue: vi.fn(async () => 0),
    applyDecision: vi.fn(async () => ({ author_id: authorId, files: null })),
    removeStory: vi.fn(async () => ({ object_key: 'social/s.jpg', display_key: null, thumb_key: null })),
    listCloseFriends: vi.fn(async () => []),
    countCloseFriends: vi.fn(async () => 0),
    addCloseFriend: vi.fn(async () => true),
    removeCloseFriend: vi.fn(async () => undefined),
    ...overrides,
  };
}

function stickerRepo(overrides: Partial<StoryStickerRepository> = {}): StoryStickerRepository {
  return {
    votePoll: vi.fn(async () => true),
    listPollVoters: vi.fn(async () => []),
    respond: vi.fn(async () => true),
    listResponses: vi.fn(async () => []),
    addAnswer: vi.fn(async (_storyId: string, _authorId: string, _body: string, outcome: ModerationOutcome) => ({
      id: '12121212-1212-4212-8212-121212121212',
      status: outcome.decision === 'approved' ? 'published' as const : 'pending_review' as const,
    })),
    listAnswers: vi.fn(async () => []),
    deleteAnswer: vi.fn(async () => true),
    listAnswerQueue: vi.fn(async () => []),
    countAnswerQueue: vi.fn(async () => 0),
    applyAnswerDecision: vi.fn(async () => ({ author_id: me.id, story_id: storyId, story_author_id: authorId })),
    mentionIds: vi.fn(async () => []),
    closeFriendIds: vi.fn(async () => []),
    ...overrides,
  };
}

function candidate(overrides: Partial<TagCandidateRow> = {}): TagCandidateRow {
  return { id: authorId, username: 'bravo', avatar_path: null, blocked: false, tag_permission: 'everyone', follows_author: false, ...overrides };
}

function tagRepo(rows: TagCandidateRow[] = [candidate()]): TagRepository {
  return { candidatesById: vi.fn(async () => rows) } as unknown as TagRepository;
}

function followRepo(row: SocialProfileRow | null = profile()): FollowRepository {
  return { getProfile: vi.fn(async () => row) } as unknown as FollowRepository;
}

function conversations(overrides: Partial<ConversationRepository> = {}): ConversationRepository {
  return {
    getOrCreateDirect: vi.fn(async () => conversationId),
    sendMessage: vi.fn(async () => ({ message_id: '88888888-8888-4888-8888-888888888888', inserted: true })),
    sendStoryReply: vi.fn(async () => ({ message_id: '88888888-8888-4888-8888-888888888888', inserted: true })),
    openStoryRequest: vi.fn(async () => conversationId),
    ...overrides,
  } as unknown as ConversationRepository;
}

function storage(): MediaStorage {
  return {
    createReadUrl: vi.fn(async (key: string) => `https://r2/get/${key}`),
    deleteObject: vi.fn(async () => undefined),
  } as unknown as MediaStorage;
}

function moderation(outcome = approved): ModerationService {
  return { moderateImage: vi.fn(async () => outcome), moderateText: vi.fn(async () => outcome) };
}

function notifier(): CommunityNotifier {
  return {
    notifyNewMessage: vi.fn(async () => undefined),
    notifyReaction: vi.fn(async () => undefined),
    notifyFriendRequestReceived: vi.fn(async () => undefined),
    notifyFriendRequestAccepted: vi.fn(async () => undefined),
    notifyNewReport: vi.fn(async () => undefined),
    notifyModerationQueued: vi.fn(async () => undefined),
    notifySocialActivity: vi.fn(async () => undefined),
    notifyNoteLike: vi.fn(async () => undefined),
    notifyChallengeInvite: vi.fn(async () => undefined),
    notifyChallengeGoal: vi.fn(async () => undefined),
    notifyChallengeReminder: vi.fn(async () => undefined),
    notifyChallengeResult: vi.fn(async () => undefined),
    notifyChallengeCancelled: vi.fn(async () => undefined),
  };
}

type Setup = {
  repo?: StoryRepository; follows?: FollowRepository; chats?: ConversationRepository; store?: MediaStorage;
  mod?: ModerationService; push?: CommunityNotifier; socialEnabled?: boolean; storiesEnabled?: boolean;
  stickers?: StoryStickerRepository; tags?: TagRepository; notify?: (event: unknown) => void;
  music?: MusicService | null; musicEnabled?: boolean;
};

function app({
  repo = repository(), follows = followRepo(), chats = conversations(), store = storage(), mod = moderation(), push = notifier(),
  socialEnabled = true, storiesEnabled = true, stickers = stickerRepo(), tags = tagRepo(), notify = () => undefined,
  music = null, musicEnabled = true,
}: Setup = {}) {
  return buildApp({
    authTokenVerifier: verify,
    socialEnabled,
    storiesEnabled,
    communityEnabled: true,
    rateLimit: { disabled: true },
    communityNotifier: push,
    storyService: createStoryService({
      repository: repo,
      followRepository: follows,
      conversations: chats,
      stickers,
      tags,
      notify,
      storage: store,
      moderation: mod,
      signAvatars: async () => new Map(),
      lookupRole: async (userId) => (userId === admin.id ? 'admin' : 'user'),
      music,
      musicEnabled: () => musicEnabled,
    }),
  });
}

const ROUTES: Array<['GET' | 'POST' | 'PATCH' | 'DELETE', string]> = [
  ['POST', '/v1/social/stories'],
  ['GET', '/v1/social/stories/tray'],
  ['GET', '/v1/social/stories/archive'],
  ['GET', `/v1/social/users/${authorId}/stories`],
  ['POST', `/v1/social/stories/${storyId}/view`],
  ['GET', `/v1/social/stories/${storyId}/viewers`],
  ['DELETE', `/v1/social/stories/${storyId}`],
  ['PUT' as 'PATCH', `/v1/social/stories/${storyId}/like`],
  ['DELETE', `/v1/social/stories/${storyId}/like`],
  ['GET', `/v1/social/users/${authorId}/highlights`],
  ['GET', `/v1/social/highlights/${highlightId}`],
  ['POST', '/v1/social/highlights'],
  ['PATCH', `/v1/social/highlights/${highlightId}`],
  ['DELETE', `/v1/social/highlights/${highlightId}`],
];

describe('story kill switches and auth', () => {
  it.each(ROUTES)('%s %s answers 404 while SOCIAL_ENABLED is off', async (method, url) => {
    const repo = repository();
    const response = await app({ repo, socialEnabled: false }).inject({ method, url, headers });
    expect(response.statusCode).toBe(404);
    expect(repo.getStory).not.toHaveBeenCalled();
  });

  it.each(ROUTES)('%s %s answers 404 while STORIES_ENABLED is off', async (method, url) => {
    const response = await app({ storiesEnabled: false }).inject({ method, url, headers });
    expect(response.statusCode).toBe(404);
  });

  it.each(ROUTES)('%s %s needs a session', async (method, url) => {
    const response = await app().inject({ method, url });
    expect(response.statusCode).toBe(401);
  });
});

describe('creating stories', () => {
  it('publishes a story and checks the overlay text', async () => {
    const repo = repository({ getStory: vi.fn(async () => storyRow({ author_id: me.id })) });
    const mod = moderation();
    const response = await app({ repo, mod }).inject({
      method: 'POST', url: '/v1/social/stories', headers,
      payload: { upload_id: uploadId, overlays: [{ type: 'text', text: 'Push day', x: 0.5, y: 0.4 }, { type: 'emoji', emoji: '🔥', x: 0.2, y: 0.8 }] },
    });
    expect(response.statusCode).toBe(201);
    expect(mod.moderateText).toHaveBeenCalledWith('Push day\n🔥');
    expect(repo.createStory).toHaveBeenCalledWith(expect.objectContaining({ authorId: me.id, uploadId, overlayOutcome: approved }));
    const story = response.json().story;
    expect(story).toMatchObject({ id: storyId, is_own: true, view_count: 3, media: { kind: 'image', url: 'https://r2/get/social/s_d.jpg' } });
  });

  it('skips the text check without overlays', async () => {
    const mod = moderation();
    const repo = repository();
    await app({ repo, mod }).inject({ method: 'POST', url: '/v1/social/stories', headers, payload: { upload_id: uploadId } });
    expect(mod.moderateText).not.toHaveBeenCalled();
    expect(repo.createStory).toHaveBeenCalledWith(expect.objectContaining({ overlayOutcome: null, overlays: [] }));
  });

  it('holds stories when the text check fails and tells the admins', async () => {
    const mod: ModerationService = { moderateImage: vi.fn(), moderateText: vi.fn(async () => { throw new Error('down'); }) };
    const repo = repository({
      createStory: vi.fn(async () => ({ ok: true as const, storyId, status: 'pending_review' as const })),
      getStory: vi.fn(async () => storyRow({ author_id: me.id, status: 'pending_review' })),
    });
    const push = notifier();
    const response = await app({ repo, mod, push }).inject({
      method: 'POST', url: '/v1/social/stories', headers, payload: { upload_id: uploadId, overlays: [{ type: 'text', text: 'Hi', x: 0, y: 0 }] },
    });
    expect(response.statusCode).toBe(201);
    expect(repo.createStory).toHaveBeenCalledWith(expect.objectContaining({ overlayOutcome: expect.objectContaining({ decision: 'pending_review', provider: 'unavailable' }) }));
    expect(push.notifyModerationQueued).toHaveBeenCalled();
  });

  it('passes a flagged text outcome on', async () => {
    const repo = repository();
    await app({ repo, mod: moderation(held) }).inject({
      method: 'POST', url: '/v1/social/stories', headers, payload: { upload_id: uploadId, overlays: [{ type: 'text', text: 'x', x: 0, y: 0 }] },
    });
    expect(repo.createStory).toHaveBeenCalledWith(expect.objectContaining({ overlayOutcome: held }));
  });

  it('refuses invalid or blocked uploads', async () => {
    const invalid = repository({ createStory: vi.fn(async () => ({ ok: false as const, reason: 'invalid_upload' as const })) });
    const blocked = repository({ createStory: vi.fn(async () => ({ ok: false as const, reason: 'blocked_media' as const })) });
    for (const repo of [invalid, blocked]) {
      const response = await app({ repo }).inject({ method: 'POST', url: '/v1/social/stories', headers, payload: { upload_id: uploadId } });
      expect(response.statusCode).toBe(422);
      expect(response.json().error.code).toBe('POST_MEDIA_INVALID');
    }
  });

  it('enforces the daily limit', async () => {
    const repo = repository({ countRecentStories: vi.fn(async () => 50) });
    const response = await app({ repo }).inject({ method: 'POST', url: '/v1/social/stories', headers, payload: { upload_id: uploadId } });
    expect(response.statusCode).toBe(429);
    expect(repo.createStory).not.toHaveBeenCalled();
  });

  it('validates overlays strictly', async () => {
    const bad = [
      { type: 'text', text: 'x', x: 2, y: 0 },
      { type: 'text', text: 'x'.repeat(151), x: 0, y: 0 },
      { type: 'text', text: 'x', x: 0, y: 0, color: 'red' },
      { type: 'image', url: 'https://evil', x: 0, y: 0 },
      { type: 'emoji', emoji: '🔥', x: 0, y: 0, extra: true },
    ];
    for (const overlay of bad) {
      const response = await app().inject({ method: 'POST', url: '/v1/social/stories', headers, payload: { upload_id: uploadId, overlays: [overlay] } });
      expect(response.statusCode).toBe(400);
    }
    const tooMany = Array.from({ length: 21 }, () => ({ type: 'emoji', emoji: '🔥', x: 0, y: 0 }));
    expect((await app().inject({ method: 'POST', url: '/v1/social/stories', headers, payload: { upload_id: uploadId, overlays: tooMany } })).statusCode).toBe(400);
  });
});

describe('watching stories', () => {
  it('lists the tray with unseen state', async () => {
    const repo = repository({
      listTray: vi.fn(async () => [
        { author_id: me.id, author_username: 'alpha', author_avatar_path: null, story_count: 1, unseen_count: 1, latest_at: 't' },
        { author_id: authorId, author_username: 'bravo', author_avatar_path: null, story_count: 2, unseen_count: 0, latest_at: 't' },
      ]),
    });
    const response = await app({ repo }).inject({ method: 'GET', url: '/v1/social/stories/tray', headers });
    expect(response.json().items).toEqual([
      expect.objectContaining({ is_own: true, has_unseen: true, story_count: 1 }),
      expect.objectContaining({ is_own: false, has_unseen: false, story_count: 2, author: expect.objectContaining({ username: 'bravo' }) }),
    ]);
  });

  it('shows stories of public profiles and hides private ones without following', async () => {
    const open = await app().inject({ method: 'GET', url: `/v1/social/users/${authorId}/stories`, headers });
    expect(open.json().stories).toHaveLength(1);
    expect(open.json().stories[0].view_count).toBeNull();

    const repo = repository();
    const closed = await app({ repo, follows: followRepo(profile({ is_private: true })) }).inject({ method: 'GET', url: `/v1/social/users/${authorId}/stories`, headers });
    // Without access only stories that mention the viewer (S17b); this one does not.
    expect(closed.json().stories).toEqual([]);

    const blocked = await app({ follows: followRepo(profile({ blocked_by_me: true })) }).inject({ method: 'GET', url: `/v1/social/users/${authorId}/stories`, headers });
    expect(blocked.json().stories).toEqual([]);

    const missing = await app({ follows: followRepo(null) }).inject({ method: 'GET', url: `/v1/social/users/${authorId}/stories`, headers });
    expect(missing.statusCode).toBe(404);
  });

  it('records views only for visible, active stories of others', async () => {
    const repo = repository();
    expect((await app({ repo }).inject({ method: 'POST', url: `/v1/social/stories/${storyId}/view`, headers })).statusCode).toBe(204);
    expect(repo.recordView).toHaveBeenCalledWith(storyId, me.id);

    const own = repository({ getStory: vi.fn(async () => storyRow({ author_id: me.id })) });
    await app({ repo: own }).inject({ method: 'POST', url: `/v1/social/stories/${storyId}/view`, headers });
    expect(own.recordView).not.toHaveBeenCalled();

    for (const row of [storyRow({ is_active: false }), storyRow({ status: 'pending_review' }), storyRow({ status: 'removed' }), null]) {
      const hidden = repository({ getStory: vi.fn(async () => row) });
      const response = await app({ repo: hidden }).inject({ method: 'POST', url: `/v1/social/stories/${storyId}/view`, headers });
      expect(response.statusCode).toBe(404);
      expect(hidden.recordView).not.toHaveBeenCalled();
    }

    const privateRepo = repository();
    const response = await app({ repo: privateRepo, follows: followRepo(profile({ is_private: true })) }).inject({ method: 'POST', url: `/v1/social/stories/${storyId}/view`, headers });
    expect(response.statusCode).toBe(404);
  });

  it('lists viewers for the author only', async () => {
    const repo = repository({
      getStory: vi.fn(async () => storyRow({ author_id: me.id })),
      listViewers: vi.fn(async () => [{ id: authorId, username: 'bravo', avatar_path: null, viewed_at: '2026-12-11 11:00:00+00', liked: true }]),
    });
    const response = await app({ repo }).inject({ method: 'GET', url: `/v1/social/stories/${storyId}/viewers`, headers });
    expect(response.json()).toEqual({ viewers: [expect.objectContaining({ username: 'bravo', liked: true })], view_count: 3, like_count: 2, next_cursor: null });

    const foreign = await app().inject({ method: 'GET', url: `/v1/social/stories/${storyId}/viewers`, headers });
    expect(foreign.statusCode).toBe(404);
  });

  it('deletes own stories and their files', async () => {
    const store = storage();
    const repo = repository();
    expect((await app({ repo, store }).inject({ method: 'DELETE', url: `/v1/social/stories/${storyId}`, headers })).statusCode).toBe(204);
    expect(repo.deleteStory).toHaveBeenCalledWith(storyId, me.id);
    expect(store.deleteObject).toHaveBeenCalledWith('social/s.jpg');

    const notMine = repository({ deleteStory: vi.fn(async () => null) });
    expect((await app({ repo: notMine }).inject({ method: 'DELETE', url: `/v1/social/stories/${storyId}`, headers })).statusCode).toBe(404);
  });

  it('returns video stories with poster and duration', async () => {
    const repo = repository({
      listActiveStories: vi.fn(async () => [storyRow({ kind: 'video', object_key: 'social/v_v.mp4', display_key: null, thumb_key: null, poster_key: 'social/p_d.jpg', duration_ms: 12_345 })]),
    });
    const response = await app({ repo }).inject({ method: 'GET', url: `/v1/social/users/${authorId}/stories`, headers });
    expect(response.json().stories[0].media).toEqual(expect.objectContaining({
      kind: 'video', url: 'https://r2/get/social/v_v.mp4', poster_url: 'https://r2/get/social/p_d.jpg', thumb_url: null, duration_seconds: 12.3,
    }));
  });
});

describe('story replies', () => {
  const payload = { client_message_id: 'reply-12345678', body: 'Stark!' };

  it('sends a story reply with the story attached into the direct chat', async () => {
    const chats = conversations();
    const push = notifier();
    const response = await app({ chats, push }).inject({ method: 'POST', url: `/v1/social/stories/${storyId}/reply`, headers, payload });
    expect(response.statusCode).toBe(200);
    expect(chats.openStoryRequest).toHaveBeenCalledWith(me.id, authorId);
    expect(chats.sendStoryReply).toHaveBeenCalledWith(me.id, conversationId, { client_message_id: 'reply-12345678', story_id: storyId, body: 'Stark!' });
    expect(chats.sendMessage).not.toHaveBeenCalled();
    expect(push.notifyNewMessage).toHaveBeenCalled();
  });

  it('sends a quick reaction like any reply', async () => {
    const chats = conversations();
    const response = await app({ chats }).inject({
      method: 'POST', url: `/v1/social/stories/${storyId}/reply`, headers, payload: { client_message_id: 'react-12345678', body: '🔥' },
    });
    expect(response.statusCode).toBe(200);
    expect(chats.sendStoryReply).toHaveBeenCalledWith(me.id, conversationId, expect.objectContaining({ body: '🔥' }));
  });

  it('refuses own stories, hidden stories and non-friends', async () => {
    const own = repository({ getStory: vi.fn(async () => storyRow({ author_id: me.id })) });
    expect((await app({ repo: own }).inject({ method: 'POST', url: `/v1/social/stories/${storyId}/reply`, headers, payload })).statusCode).toBe(400);

    const expired = repository({ getStory: vi.fn(async () => storyRow({ is_active: false })) });
    expect((await app({ repo: expired }).inject({ method: 'POST', url: `/v1/social/stories/${storyId}/reply`, headers, payload })).statusCode).toBe(404);

    const blocked = conversations({ openStoryRequest: vi.fn(async () => { throw Object.assign(new Error('blocked'), { code: 'GRBLK' }); }) });
    const response = await app({ chats: blocked }).inject({ method: 'POST', url: `/v1/social/stories/${storyId}/reply`, headers, payload });
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
    expect(blocked.sendStoryReply).not.toHaveBeenCalled();
  });

  it('recognises quick reactions and reads overlay text', () => {
    expect(isStoryReaction('🔥')).toBe(true);
    expect(isStoryReaction(' 😂 ')).toBe(true);
    expect(isStoryReaction('🔥 stark')).toBe(false);
    expect(isStoryReaction(null)).toBe(false);
    expect(overlayText([{ type: 'emoji', emoji: '💪', x: 0, y: 0, scale: 1, rotation: 0 }])).toBe('💪');
  });
});

describe('highlights', () => {
  const summary = { id: highlightId, owner_id: authorId, title: 'Gym', story_count: 2, created_at: 't', cover_key: 'social/s_t.jpg' };

  it('lists highlights on visible profiles only', async () => {
    const repo = repository({ listHighlights: vi.fn(async () => [summary]) });
    const response = await app({ repo }).inject({ method: 'GET', url: `/v1/social/users/${authorId}/highlights`, headers });
    expect(response.json().highlights).toEqual([{ id: highlightId, title: 'Gym', cover_url: 'https://r2/get/social/s_t.jpg', story_count: 2, created_at: 't' }]);

    const hidden = repository({ listHighlights: vi.fn(async () => [summary]) });
    const closed = await app({ repo: hidden, follows: followRepo(profile({ is_private: true })) }).inject({ method: 'GET', url: `/v1/social/users/${authorId}/highlights`, headers });
    expect(closed.json().highlights).toEqual([]);
    expect(hidden.listHighlights).not.toHaveBeenCalled();
  });

  it('opens a highlight with its stories', async () => {
    const repo = repository({
      getHighlight: vi.fn(async () => ({ ...summary, story_count: 0, cover_key: null })),
      listHighlights: vi.fn(async () => [summary]),
      listHighlightStories: vi.fn(async () => [storyRow({ is_active: false })]),
    });
    const response = await app({ repo }).inject({ method: 'GET', url: `/v1/social/highlights/${highlightId}`, headers });
    expect(response.statusCode).toBe(200);
    expect(response.json().highlight.title).toBe('Gym');
    expect(response.json().stories).toHaveLength(1);

    const closed = await app({ repo, follows: followRepo(profile({ is_private: true })) }).inject({ method: 'GET', url: `/v1/social/highlights/${highlightId}`, headers });
    expect(closed.statusCode).toBe(404);
  });

  it('creates, updates and deletes own highlights', async () => {
    const repo = repository({ listHighlights: vi.fn(async () => [{ ...summary, owner_id: me.id }]) });
    const created = await app({ repo }).inject({ method: 'POST', url: '/v1/social/highlights', headers, payload: { title: ' Gym ', story_ids: [storyId, storyId] } });
    expect(created.statusCode).toBe(201);
    expect(repo.createHighlight).toHaveBeenCalledWith(me.id, 'Gym', [storyId]);

    const updated = await app({ repo }).inject({ method: 'PATCH', url: `/v1/social/highlights/${highlightId}`, headers, payload: { title: 'Beine', cover_story_id: storyId } });
    expect(updated.statusCode).toBe(200);
    expect(repo.updateHighlight).toHaveBeenCalledWith(highlightId, me.id, expect.objectContaining({ title: 'Beine', coverStoryId: storyId }));

    expect((await app({ repo }).inject({ method: 'DELETE', url: `/v1/social/highlights/${highlightId}`, headers })).statusCode).toBe(204);
  });

  it('rejects foreign highlights, empty patches, long titles and the limit', async () => {
    const foreign = repository({ updateHighlight: vi.fn(async () => false), deleteHighlight: vi.fn(async () => false) });
    expect((await app({ repo: foreign }).inject({ method: 'PATCH', url: `/v1/social/highlights/${highlightId}`, headers, payload: { title: 'x' } })).statusCode).toBe(404);
    expect((await app({ repo: foreign }).inject({ method: 'DELETE', url: `/v1/social/highlights/${highlightId}`, headers })).statusCode).toBe(404);
    expect((await app().inject({ method: 'PATCH', url: `/v1/social/highlights/${highlightId}`, headers, payload: {} })).statusCode).toBe(400);
    expect((await app().inject({ method: 'POST', url: '/v1/social/highlights', headers, payload: { title: 'x'.repeat(31), story_ids: [storyId] } })).statusCode).toBe(400);
    const full = repository({ countHighlights: vi.fn(async () => 50) });
    expect((await app({ repo: full }).inject({ method: 'POST', url: '/v1/social/highlights', headers, payload: { title: 'x', story_ids: [storyId] } })).statusCode).toBe(429);
    const noneOwn = repository({ createHighlight: vi.fn(async () => null) });
    expect((await app({ repo: noneOwn }).inject({ method: 'POST', url: '/v1/social/highlights', headers, payload: { title: 'x', story_ids: [storyId] } })).statusCode).toBe(404);
  });
});

function adminApp(repo: StoryRepository, store = storage(), stickers = stickerRepo(), notify: (event: unknown) => void = () => undefined) {
  return buildApp({
    authTokenVerifier: verify,
    rateLimit: { disabled: true },
    mediaUploadService: { listModerationQueue: vi.fn(async () => ({ items: [], open_count: 0 })) } as never,
    postService: { listQueue: vi.fn(async () => ({ posts: [], comments: [], counts: { posts: 0, comments: 0 } })) } as never,
    storyService: createStoryService({
      repository: repo, followRepository: followRepo(), conversations: conversations(), storage: store, moderation: moderation(),
      stickers, notify,
      signAvatars: async () => new Map(), lookupRole: async (userId) => (userId === admin.id ? 'admin' : 'user'),
    }),
  });
}
describe('story moderation', () => {


  it('adds held stories to the admin queue with video links', async () => {
    const repo = repository({
      listQueue: vi.fn(async () => [{
        ...storyRow({ status: 'pending_review', kind: 'video', object_key: 'social/v_v.mp4', display_key: null, thumb_key: null, poster_key: 'social/p.jpg' }),
        upload_id: uploadId, categories: [],
      }]),
      countQueue: vi.fn(async () => 1),
    });
    const response = await adminApp(repo).inject({ method: 'GET', url: '/v1/admin/social/moderation', headers: adminHeaders });
    expect(response.statusCode).toBe(200);
    expect(response.json().open_count).toBe(1);
    expect(response.json().items).toEqual([expect.objectContaining({
      target_type: 'story', id: storyId, text: 'Push day', preview_urls: ['https://r2/get/social/p.jpg'], video_urls: ['https://r2/get/social/v_v.mp4'],
    })]);
  });

  it('approves and removes stories', async () => {
    const repo = repository({ applyDecision: vi.fn(async () => ({ author_id: authorId, files: { object_key: 'social/s.jpg', display_key: null, thumb_key: null } })) });
    const store = storage();
    const response = await adminApp(repo, store).inject({
      method: 'PATCH', url: `/v1/admin/social/moderation/${storyId}`, headers: adminHeaders, payload: { target_type: 'story', action: 'remove' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().item).toEqual({ id: storyId, target_type: 'story', moderation_status: 'removed' });
    expect(repo.applyDecision).toHaveBeenCalledWith(storyId, admin.id, 'remove', null);
    expect(store.deleteObject).toHaveBeenCalledWith('social/s.jpg');

    const gone = repository({ applyDecision: vi.fn(async () => null) });
    const missing = await adminApp(gone).inject({
      method: 'PATCH', url: `/v1/admin/social/moderation/${storyId}`, headers: adminHeaders, payload: { target_type: 'story', action: 'approve' },
    });
    expect(missing.statusCode).toBe(404);
  });

  it('keeps the queue admin-only', async () => {
    const repo = repository();
    const response = await adminApp(repo).inject({
      method: 'PATCH', url: `/v1/admin/social/moderation/${storyId}`, headers, payload: { target_type: 'story', action: 'approve' },
    });
    expect(response.statusCode).toBe(403);
    expect(repo.applyDecision).not.toHaveBeenCalled();
  });
});

describe('story reports', () => {
  it('builds a report target for visible stories of others only', async () => {
    const service = createStoryService({
      repository: repository(), followRepository: followRepo(), conversations: conversations(), storage: storage(), moderation: moderation(),
      signAvatars: async () => new Map(), lookupRole: async () => 'user',
    });
    expect(await service.reportTarget(me.id, storyId)).toEqual({
      target_user_id: authorId,
      snapshot: expect.objectContaining({ story_id: storyId, author_username: 'bravo', text: 'Push day', kind: 'image' }),
    });
    expect(await service.reportPreviewUrls(storyId)).toEqual(['https://r2/get/social/s_t.jpg']);

    const own = createStoryService({
      repository: repository({ getStory: vi.fn(async () => storyRow({ author_id: me.id })) }), followRepository: followRepo(),
      conversations: conversations(), storage: storage(), moderation: moderation(), signAvatars: async () => new Map(), lookupRole: async () => 'user',
    });
    expect(await own.reportTarget(me.id, storyId)).toBeNull();
  });
});

describe('story likes (S18a)', () => {
  it('likes a visible story of someone else', async () => {
    const repo = repository();
    const response = await app({ repo }).inject({ method: 'PUT', url: `/v1/social/stories/${storyId}/like`, headers });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ liked: true });
    expect(repo.assertCanAct).toHaveBeenCalledWith(me.id);
    expect(repo.like).toHaveBeenCalledWith(storyId, me.id);
  });

  it('refuses own, expired and hidden stories', async () => {
    const own = repository({ getStory: vi.fn(async () => storyRow({ author_id: me.id })) });
    expect((await app({ repo: own }).inject({ method: 'PUT', url: `/v1/social/stories/${storyId}/like`, headers })).statusCode).toBe(400);
    expect(own.like).not.toHaveBeenCalled();

    const expired = repository({ getStory: vi.fn(async () => storyRow({ is_active: false })) });
    expect((await app({ repo: expired }).inject({ method: 'PUT', url: `/v1/social/stories/${storyId}/like`, headers })).statusCode).toBe(404);

    const hidden = repository();
    const privateProfile = followRepo(profile({ is_private: true }));
    expect((await app({ repo: hidden, follows: privateProfile }).inject({ method: 'PUT', url: `/v1/social/stories/${storyId}/like`, headers })).statusCode).toBe(404);
    expect(hidden.like).not.toHaveBeenCalled();
  });

  it('unlikes without a visibility check', async () => {
    const repo = repository({ getStory: vi.fn(async () => null) });
    const response = await app({ repo }).inject({ method: 'DELETE', url: `/v1/social/stories/${storyId}/like`, headers });
    expect(response.json()).toEqual({ liked: false });
    expect(repo.unlike).toHaveBeenCalledWith(storyId, me.id);
  });

  it('shows the like count only to the author', async () => {
    const foreign = await app({ repo: repository({ listActiveStories: vi.fn(async () => [storyRow({ liked_by_me: true })]) }) })
      .inject({ method: 'GET', url: `/v1/social/users/${authorId}/stories`, headers });
    expect(foreign.json().stories[0]).toEqual(expect.objectContaining({ liked_by_me: true, like_count: null, view_count: null }));

    const own = await app({ repo: repository({ listActiveStories: vi.fn(async () => [storyRow({ author_id: me.id })]) }) })
      .inject({ method: 'GET', url: `/v1/social/users/${me.id}/stories`, headers });
    expect(own.json().stories[0]).toEqual(expect.objectContaining({ like_count: 2, view_count: 3 }));
  });
});

describe('story previews for chat replies (S18a)', () => {
  function service(repo: StoryRepository, follows = followRepo()) {
    return createStoryService({
      repository: repo, followRepository: follows, conversations: conversations(), storage: storage(),
      moderation: moderation(), signAvatars: async () => new Map(), lookupRole: async () => 'user',
    });
  }

  it('previews active stories the viewer may see', async () => {
    const previews = await service(repository()).sharePreviews(me.id, [storyId]);
    expect(previews.get(storyId)).toEqual({
      id: storyId, author_id: authorId, media_kind: 'image', thumb_url: 'https://r2/get/social/s_t.jpg', is_active: true,
    });
  });

  it('hides expired, removed and private stories from others, but not from the author', async () => {
    const expired = await service(repository({ getStories: vi.fn(async () => [storyRow({ is_active: false })]) })).sharePreviews(me.id, [storyId]);
    expect(expired.size).toBe(0);
    const removed = await service(repository({ getStories: vi.fn(async () => [storyRow({ status: 'removed', is_active: false })]) })).sharePreviews(me.id, [storyId]);
    expect(removed.size).toBe(0);
    const hidden = await service(repository(), followRepo(profile({ is_private: true }))).sharePreviews(me.id, [storyId]);
    expect(hidden.size).toBe(0);
    const ownExpired = await service(repository({ getStories: vi.fn(async () => [storyRow({ author_id: me.id, is_active: false })]) })).sharePreviews(me.id, [storyId]);
    expect(ownExpired.get(storyId)?.is_active).toBe(false);
  });

  it('uses the poster for video stories', async () => {
    const repo = repository({ getStories: vi.fn(async () => [storyRow({ kind: 'video', display_key: null, thumb_key: null, poster_key: 'social/p.jpg' })]) });
    const previews = await service(repo).sharePreviews(me.id, [storyId]);
    expect(previews.get(storyId)).toEqual(expect.objectContaining({ media_kind: 'video', thumb_url: 'https://r2/get/social/p.jpg' }));
  });
});

describe('story replies in chats (S18a)', () => {
  it('words the push for replies and reactions', async () => {
    const { storyReplyPushText } = await import('../src/modules/community/communityNotifier.js');
    expect(storyReplyPushText('🔥')).toBe('hat auf deine Story reagiert: 🔥');
    expect(storyReplyPushText('Stark gemacht!')).toBe('hat auf deine Story geantwortet: Stark gemacht!');
  });

  it('attaches story previews the reader may see and marks the rest unavailable', async () => {
    const { createConversationService } = await import('../src/modules/community/conversationService.js');
    const row = {
      id: '99999999-9999-4999-8999-999999999999', conversation_id: conversationId, sender_id: me.id, sender_username: 'alpha',
      kind: 'story_reply' as const, body: '🔥', video_id: null, video_title: null, video_thumbnail_url: null, video_available: false,
      post_id: null, story_id: storyId, system_event: null, client_message_id: null, created_at: '2026-12-11 10:00:00+00', deleted: false,
    };
    const repo = {
      getMessage: vi.fn(async () => row),
      sendMessage: vi.fn(async () => ({ message_id: row.id, inserted: true })),
    } as unknown as ConversationRepository;
    const preview = { id: storyId, author_id: authorId, media_kind: 'image' as const, thumb_url: 'https://r2/t.jpg', is_active: true };
    const visible = createConversationService(repo, async () => new Map(), null, async () => new Map([[storyId, preview]]));
    const hidden = createConversationService(repo, async () => new Map(), null, async () => new Map());
    const failing = createConversationService(repo, async () => new Map(), null, async () => { throw new Error('down'); });

    // sendMessage returns the stored message as the reader sees it (loaded via getMessage).
    const load = async (service: ReturnType<typeof createConversationService>) => (
      await service.sendMessage(me, { id: conversationId }, { client_message_id: 'msg-12345678', kind: 'text', body: 'x' })
    ).message;
    expect((await load(visible)).story).toEqual({ id: storyId, available: true, preview });
    expect((await load(hidden)).story).toEqual({ id: storyId, available: false, preview: null });
    expect((await load(failing)).story).toEqual({ id: storyId, available: false, preview: null });
  });
});

describe('story replies setting (S18b)', () => {
  const payload = { client_message_id: 'reply-12345678', body: 'Stark!' };
  const reply = (follows: FollowRepository, chats = conversations()) => app({ follows, chats })
    .inject({ method: 'POST', url: `/v1/social/stories/${storyId}/reply`, headers, payload });

  it('lets everybody who may see the story answer by default', async () => {
    const chats = conversations();
    expect((await reply(followRepo(profile()), chats)).statusCode).toBe(200);
    expect(chats.openStoryRequest).toHaveBeenCalledWith(me.id, authorId);
  });

  it('refuses when the author switched replies off', async () => {
    const chats = conversations();
    const response = await reply(followRepo(profile({ story_replies: 'off', friendship_status: 'accepted' })), chats);
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('STORY_REPLIES_OFF');
    expect(chats.openStoryRequest).not.toHaveBeenCalled();
  });

  it('"following" lets friends and people the author follows answer', async () => {
    expect((await reply(followRepo(profile({ story_replies: 'following' })))).statusCode).toBe(403);
    expect((await reply(followRepo(profile({ story_replies: 'following', follows_you_status: 'accepted' })))).statusCode).toBe(200);
    expect((await reply(followRepo(profile({ story_replies: 'following', friendship_status: 'accepted' })))).statusCode).toBe(200);
    expect((await reply(followRepo(profile({ story_replies: 'following', follows_you_status: 'pending' })))).statusCode).toBe(403);
  });

  it('tells the viewer whether replying works', async () => {
    const list = async (follows: FollowRepository) => (await app({ follows }).inject({ method: 'GET', url: `/v1/social/users/${authorId}/stories`, headers })).json().stories[0];
    expect((await list(followRepo(profile()))).can_reply).toBe(true);
    expect((await list(followRepo(profile({ story_replies: 'off' })))).can_reply).toBe(false);
    const own = await app({ repo: repository({ listActiveStories: vi.fn(async () => [storyRow({ author_id: me.id })]) }) })
      .inject({ method: 'GET', url: `/v1/social/users/${me.id}/stories`, headers });
    expect(own.json().stories[0].can_reply).toBe(false);
  });
});

// S17d: close friends
describe('close friends stories', () => {
  const friendId = '99999999-9999-4999-8999-999999999999';

  it('creates close-friends stories and shows the audience and the tray ring', async () => {
    const repo = repository({
      getStory: vi.fn(async () => storyRow({ author_id: me.id, audience: 'close_friends' })),
      listTray: vi.fn(async () => [{ author_id: authorId, author_username: 'bravo', author_avatar_path: null, story_count: 2, unseen_count: 1, latest_at: 't', has_close_friends: true }]),
    });
    const created = await app({ repo }).inject({ method: 'POST', url: '/v1/social/stories', headers, payload: { upload_id: uploadId, audience: 'close_friends' } });
    expect(created.statusCode).toBe(201);
    expect(repo.createStory).toHaveBeenCalledWith(expect.objectContaining({ audience: 'close_friends' }));
    expect(created.json().story.audience).toBe('close_friends');

    const plain = await app({ repo: repository() }).inject({ method: 'POST', url: '/v1/social/stories', headers, payload: { upload_id: uploadId } });
    expect(plain.json().story.audience).toBe('everyone');
    const bad = await app({ repo }).inject({ method: 'POST', url: '/v1/social/stories', headers, payload: { upload_id: uploadId, audience: 'friends' } });
    expect(bad.statusCode).toBe(400);

    const tray = await app({ repo }).inject({ method: 'GET', url: '/v1/social/stories/tray', headers });
    expect(tray.json().items[0].close_friends).toBe(true);
  });

  it('checks, counts and plays the music of a story (S17c)', async () => {
    const trackId = '77777777-7777-4777-8777-777777777777';
    const layer = { type: 'music', track_id: trackId, start_ms: 2000, duration_ms: 10_000, style: 'pill', x: 0.5, y: 0.4 };
    const music = {
      list: vi.fn(), genres: vi.fn(), adminList: vi.fn(), adminUpdate: vi.fn(),
      checkClip: vi.fn(async () => undefined),
      recordUse: vi.fn(async () => undefined),
      resolveClips: vi.fn(async () => new Map([[trackId, { track_id: trackId, title: 'Morning Run', artist: 'Grow Studio', attribution: null, url: 'https://r2/music.m4a' }]])),
    } satisfies MusicService;
    const stored = { ...layer, scale: 1, rotation: 0 };
    const repo = repository({ getStory: vi.fn(async () => storyRow({ author_id: me.id, overlays: [stored] as never })) });

    const created = await app({ repo, music }).inject({ method: 'POST', url: '/v1/social/stories', headers, payload: { upload_id: uploadId, overlays: [layer] } });
    expect(created.statusCode).toBe(201);
    expect(music.checkClip).toHaveBeenCalledWith(expect.objectContaining({ track_id: trackId, start_ms: 2000, duration_ms: 10_000 }));
    expect(repo.createStory).toHaveBeenCalledWith(expect.objectContaining({ overlays: [expect.objectContaining({ type: 'music', style: 'pill' })] }));
    expect(music.recordUse).toHaveBeenCalledWith(trackId);
    expect(created.json().story.overlays).toEqual([{ ...stored, title: 'Morning Run', artist: 'Grow Studio', attribution: null, url: 'https://r2/music.m4a' }]);

    // Kill switch: the story is posted without music and nothing plays.
    const offRepo = repository({ getStory: vi.fn(async () => storyRow({ author_id: me.id, overlays: [stored] as never })) });
    const off = await app({ repo: offRepo, music, musicEnabled: false }).inject({ method: 'POST', url: '/v1/social/stories', headers, payload: { upload_id: uploadId, overlays: [layer] } });
    expect(off.statusCode).toBe(201);
    expect(offRepo.createStory).toHaveBeenCalledWith(expect.objectContaining({ overlays: [] }));
    expect(off.json().story.overlays).toEqual([]);
    expect(music.checkClip).toHaveBeenCalledTimes(1);
  });

  it('refuses a story with a switched-off song', async () => {
    const music = {
      list: vi.fn(), genres: vi.fn(), adminList: vi.fn(), adminUpdate: vi.fn(), recordUse: vi.fn(), resolveClips: vi.fn(),
      checkClip: vi.fn(async () => { throw new AppError(422, 'MUSIC_TRACK_NOT_FOUND', 'gone'); }),
    } satisfies MusicService;
    const repo = repository();
    const layer = { type: 'music', track_id: '77777777-7777-4777-8777-777777777777', start_ms: 0, duration_ms: 5_000, x: 0.5, y: 0.5 };
    const response = await app({ repo, music }).inject({ method: 'POST', url: '/v1/social/stories', headers, payload: { upload_id: uploadId, overlays: [layer] } });
    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe('MUSIC_TRACK_NOT_FOUND');
    expect(repo.createStory).not.toHaveBeenCalled();
  });

  it('hides close-friends stories from people who are not on the list', async () => {
    const hidden = repository({ getStory: vi.fn(async () => storyRow({ audience: 'close_friends', viewer_is_close_friend: false })) });
    expect((await app({ repo: hidden }).inject({ method: 'POST', url: `/v1/social/stories/${storyId}/view`, headers })).statusCode).toBe(404);
    expect((await app({ repo: hidden }).inject({ method: 'PUT', url: `/v1/social/stories/${storyId}/like`, headers })).statusCode).toBe(404);
    expect(hidden.recordView).not.toHaveBeenCalled();

    const listed = repository({ getStory: vi.fn(async () => storyRow({ audience: 'close_friends', viewer_is_close_friend: true })) });
    expect((await app({ repo: listed }).inject({ method: 'POST', url: `/v1/social/stories/${storyId}/view`, headers })).statusCode).toBe(204);
  });

  it('manages the own list', async () => {
    const repo = repository({ listCloseFriends: vi.fn(async () => [{ id: friendId, username: 'buddy', avatar_path: null, added_at: 't' }]) });
    const list = await app({ repo }).inject({ method: 'GET', url: '/v1/social/close-friends', headers });
    expect(list.json()).toEqual({ users: [{ id: friendId, username: 'buddy', avatar_url: null, added_at: 't' }], count: 1, max: 500 });

    expect((await app({ repo }).inject({ method: 'PUT', url: `/v1/social/close-friends/${friendId}`, headers })).statusCode).toBe(204);
    expect(repo.addCloseFriend).toHaveBeenCalledWith(me.id, friendId);
    expect((await app({ repo }).inject({ method: 'DELETE', url: `/v1/social/close-friends/${friendId}`, headers })).statusCode).toBe(204);
    expect(repo.removeCloseFriend).toHaveBeenCalledWith(me.id, friendId);

    expect((await app({ repo }).inject({ method: 'PUT', url: `/v1/social/close-friends/${me.id}`, headers })).statusCode).toBe(400);
    const missing = repository({ addCloseFriend: vi.fn(async () => false) });
    expect((await app({ repo: missing }).inject({ method: 'PUT', url: `/v1/social/close-friends/${friendId}`, headers })).json().error.code).toBe('USER_NOT_FOUND');
    const full = repository({ countCloseFriends: vi.fn(async () => 500) });
    expect((await app({ repo: full }).inject({ method: 'PUT', url: `/v1/social/close-friends/${friendId}`, headers })).json().error.code).toBe('CLOSE_FRIENDS_LIMIT');
    expect((await app({ repo, storiesEnabled: false }).inject({ method: 'GET', url: '/v1/social/close-friends', headers })).statusCode).toBe(404);
  });
});

// S17b: interactive stickers
describe('story stickers', () => {
  const at = { x: 0.5, y: 0.5 };
  const poll = { type: 'poll', question: 'Beine oder Rücken?', options: ['Beine', 'Rücken', 'Pause'], ...at };
  const question = { type: 'question', prompt: 'Was trainierst du heute?', ...at };
  const mention = { type: 'mention', user_id: authorId, username: 'old_name', ...at };
  const pollRow = (overrides: Partial<StoryRow> = {}) => storyRow({
    overlays: [{ ...poll, scale: 1, rotation: 0 } as StoryRow['overlays'][number], { ...question, scale: 1, rotation: 0 } as StoryRow['overlays'][number]],
    ...overrides,
  });
  const create = (setup: Setup, payload: Record<string, unknown>) => app(setup).inject({
    method: 'POST', url: '/v1/social/stories', headers, payload: { upload_id: uploadId, ...payload },
  });

  it('validates sticker layers and their limits', async () => {
    const ok = await create({}, { overlays: [poll, question, { type: 'time', label: '07:45', ...at }, mention, { type: 'text', text: 'Hi', align: 'left', ...at }] });
    expect(ok.statusCode).toBe(201);
    const bad = [
      [poll, poll],
      [question, question],
      [{ ...poll, options: ['nur eine'] }],
      [{ ...poll, options: ['1', '2', '3', '4', '5', '6'] }],
      [{ ...poll, options: ['a', 'x'.repeat(26)] }],
      [{ ...question, prompt: '  ' }],
      [{ type: 'time', label: '25:00', ...at }],
      [mention, mention],
      Array.from({ length: 11 }, (_v, index) => ({ ...mention, user_id: `${String(index).padStart(8, '0')}-1111-4111-8111-111111111111` })),
      [{ type: 'text', text: 'x', align: 'justify', ...at }],
    ];
    for (const overlays of bad) {
      expect((await create({}, { overlays })).statusCode).toBe(400);
    }
  });

  it('accepts one drawing within its limits (S17b-2)', async () => {
    const stroke = { tool: 'neon', color: '#E7C98A', width: 0.02, points: [0.1, 0.1, 0.2, 0.25, 0.3, 0.4] };
    const drawing = { type: 'drawing', strokes: [stroke] };
    expect((await create({}, { overlays: [drawing] })).statusCode).toBe(201);
    const bad = [
      [drawing, drawing],
      [{ type: 'drawing', strokes: [] }],
      [{ type: 'drawing', strokes: [{ ...stroke, points: [0.1, 0.2, 0.3] }] }],
      [{ type: 'drawing', strokes: [{ ...stroke, points: [0.1, 1.2] }] }],
      [{ type: 'drawing', strokes: [{ ...stroke, tool: 'spray' }] }],
      [{ type: 'drawing', strokes: [{ ...stroke, width: 0.5 }] }],
      [{ type: 'drawing', strokes: Array.from({ length: 61 }, () => stroke) }],
      [{ type: 'drawing', strokes: Array.from({ length: 2 }, () => ({ ...stroke, points: Array.from({ length: 3002 }, () => 0.5) })) }],
      [{ ...drawing, x: 0.5 }],
    ];
    for (const overlays of bad) {
      expect((await create({}, { overlays })).statusCode).toBe(400);
    }
    expect(overlayText([{ type: 'drawing', strokes: [stroke] } as never])).toBe('');
  });

  it('checks poll and question texts with the overlay check', () => {
    expect(overlayText([
      { type: 'poll', question: 'Q?', options: ['A', 'B'], x: 0, y: 0, scale: 1, rotation: 0 },
      { type: 'question', prompt: 'Frag mich', x: 0, y: 0, scale: 1, rotation: 0 },
      { type: 'time', label: '10:00', style: 'digital', x: 0, y: 0, scale: 1, rotation: 0 },
    ])).toBe('Q?\nA\nB\nFrag mich');
    expect(pollCounts({ type: 'poll', question: '', options: ['a', 'b', 'c'], x: 0, y: 0, scale: 1, rotation: 0 }, { 0: 2, 2: 5 })).toEqual([2, 0, 5]);
  });

  it('stores mentions with the current username and announces them once published', async () => {
    const repo = repository();
    const notify = vi.fn();
    const created = await create({ repo, notify }, { overlays: [mention] });
    expect(created.statusCode).toBe(201);
    expect(repo.createStory).toHaveBeenCalledWith(expect.objectContaining({
      mentionIds: [authorId],
      overlays: [expect.objectContaining({ type: 'mention', username: 'bravo' })],
    }));
    expect(notify).toHaveBeenCalledWith({ type: 'story_mention', actorId: me.id, recipientId: authorId, storyId });

    const heldRepo = repository({ createStory: vi.fn(async () => ({ ok: true as const, storyId, status: 'pending_review' as const })) });
    const quiet = vi.fn();
    await create({ repo: heldRepo, notify: quiet }, { overlays: [mention] });
    expect(quiet).not.toHaveBeenCalled();
  });

  it('refuses mentions the person does not allow, across blocks and outside the close friends list', async () => {
    for (const row of [candidate({ tag_permission: 'off' }), candidate({ blocked: true }), candidate({ tag_permission: 'following', follows_author: false })]) {
      const response = await create({ tags: tagRepo([row]) }, { overlays: [mention] });
      expect(response.json().error.code).toBe('MENTION_NOT_ALLOWED');
    }
    expect((await create({ tags: tagRepo([]) }, { overlays: [mention] })).json().error.code).toBe('MENTION_NOT_ALLOWED');

    const notListed = await create({}, { overlays: [mention], audience: 'close_friends' });
    expect(notListed.json().error.code).toBe('MENTION_NOT_ALLOWED');
    const listed = await create({ stickers: stickerRepo({ closeFriendIds: vi.fn(async () => [authorId]) }) }, { overlays: [mention], audience: 'close_friends' });
    expect(listed.statusCode).toBe(201);
  });

  it('announces mentions of a held story when an admin approves it', async () => {
    const notify = vi.fn();
    const stickers = stickerRepo({ mentionIds: vi.fn(async () => [me.id]) });
    const response = await adminApp(repository(), storage(), stickers, notify).inject({
      method: 'PATCH', url: `/v1/admin/social/moderation/${storyId}`, headers: adminHeaders, payload: { target_type: 'story', action: 'approve' },
    });
    expect(response.statusCode).toBe(200);
    expect(notify).toHaveBeenCalledWith({ type: 'story_mention', actorId: authorId, recipientId: me.id, storyId });
  });

  it('lets mentioned people open a story on a private profile', async () => {
    const repo = repository({ listActiveStories: vi.fn(async () => [storyRow({ viewer_is_mentioned: true }), storyRow({ id: uploadId })]) });
    const listed = await app({ repo, follows: followRepo(profile({ is_private: true })) })
      .inject({ method: 'GET', url: `/v1/social/users/${authorId}/stories`, headers });
    expect(listed.json().stories.map((story: { id: string }) => story.id)).toEqual([storyId]);

    const mentioned = repository({ getStory: vi.fn(async () => storyRow({ viewer_is_mentioned: true })) });
    expect((await app({ repo: mentioned, follows: followRepo(profile({ is_private: true })) })
      .inject({ method: 'POST', url: `/v1/social/stories/${storyId}/view`, headers })).statusCode).toBe(204);
  });

  it('shows poll results and answer counts to the author only', async () => {
    const viewerRepo = repository({ listActiveStories: vi.fn(async () => [pollRow({ my_poll_vote: 1, poll_counts: { 0: 4, 1: 6 }, my_answer_count: 1, answer_count: 9 })]) });
    const seen = (await app({ repo: viewerRepo }).inject({ method: 'GET', url: `/v1/social/users/${authorId}/stories`, headers })).json().stories[0];
    expect(seen.poll).toEqual({ my_vote: 1, results: null });
    expect(seen.question).toEqual({ my_answer_count: 1, can_answer: true, answer_count: null });

    const ownRepo = repository({ listActiveStories: vi.fn(async () => [pollRow({ author_id: me.id, poll_counts: { 0: 4, 1: 6 }, answer_count: 9 })]) });
    const own = (await app({ repo: ownRepo }).inject({ method: 'GET', url: `/v1/social/users/${me.id}/stories`, headers })).json().stories[0];
    expect(own.poll).toEqual({ my_vote: null, results: { counts: [4, 6, 0], total: 10 } });
    expect(own.question).toMatchObject({ can_answer: false, answer_count: 9 });

    const plain = (await app().inject({ method: 'GET', url: `/v1/social/users/${authorId}/stories`, headers })).json().stories[0];
    expect(plain.poll).toBeNull();
    expect(plain.question).toBeNull();
  });

  it('takes one vote per person on active polls of others', async () => {
    const vote = (setup: Setup, option: unknown) => app(setup).inject({ method: 'PUT', url: `/v1/social/stories/${storyId}/poll/vote`, headers, payload: { option } });
    const stickers = stickerRepo();
    const ok = await vote({ repo: repository({ getStory: vi.fn(async () => pollRow()) }), stickers }, 2);
    expect(ok.json()).toEqual({ my_vote: 2 });
    expect(stickers.votePoll).toHaveBeenCalledWith(storyId, me.id, 2);

    expect((await vote({ repo: repository({ getStory: vi.fn(async () => pollRow()) }) }, 3)).statusCode).toBe(400);
    expect((await vote({ repo: repository({ getStory: vi.fn(async () => pollRow()) }) }, 'a')).statusCode).toBe(400);
    expect((await vote({ repo: repository({ getStory: vi.fn(async () => pollRow({ author_id: me.id })) }) }, 0)).statusCode).toBe(400);
    expect((await vote({}, 0)).json().error.code).toBe('STICKER_NOT_FOUND');
    expect((await vote({ repo: repository({ getStory: vi.fn(async () => pollRow({ is_active: false })) }) }, 0)).statusCode).toBe(404);
    const again = stickerRepo({ votePoll: vi.fn(async () => false) });
    expect((await vote({ repo: repository({ getStory: vi.fn(async () => pollRow()) }), stickers: again }, 0)).json().error.code).toBe('ALREADY_VOTED');
    expect((await vote({ repo: repository({ getStory: vi.fn(async () => pollRow()) }), storiesEnabled: false }, 0)).statusCode).toBe(404);
  });

  it('lists voters and answers for the author only', async () => {
    const voters = stickerRepo({
      listPollVoters: vi.fn(async () => [{ id: authorId, username: 'bravo', avatar_path: null, option: 1, voted_at: 't' }]),
      listAnswers: vi.fn(async () => [{ id: uploadId, body: 'Beine!', author_id: authorId, author_username: 'bravo', author_avatar_path: null, created_at: 't' }]),
    });
    const own = repository({ getStory: vi.fn(async () => pollRow({ author_id: me.id, poll_counts: { 1: 1 }, answer_count: 1 })) });
    const list = await app({ repo: own, stickers: voters }).inject({ method: 'GET', url: `/v1/social/stories/${storyId}/poll/voters`, headers });
    expect(list.json()).toEqual({
      voters: [{ id: authorId, username: 'bravo', avatar_url: null, option: 1, voted_at: 't' }], counts: [0, 1, 0], total: 1, next_cursor: null,
    });
    const answers = await app({ repo: own, stickers: voters }).inject({ method: 'GET', url: `/v1/social/stories/${storyId}/question/answers`, headers });
    expect(answers.json()).toEqual({
      answers: [{ id: uploadId, body: 'Beine!', author: { id: authorId, username: 'bravo', avatar_url: null }, created_at: 't' }], answer_count: 1, next_cursor: null,
    });

    const others = repository({ getStory: vi.fn(async () => pollRow()) });
    expect((await app({ repo: others }).inject({ method: 'GET', url: `/v1/social/stories/${storyId}/poll/voters`, headers })).statusCode).toBe(404);
    expect((await app({ repo: others }).inject({ method: 'GET', url: `/v1/social/stories/${storyId}/question/answers`, headers })).statusCode).toBe(404);

    const answerUrl = `/v1/social/stories/${storyId}/question/answers/${uploadId}`;
    expect((await app({ repo: own, stickers: voters }).inject({ method: 'DELETE', url: answerUrl, headers })).statusCode).toBe(204);
    expect(voters.deleteAnswer).toHaveBeenCalledWith(storyId, uploadId);
    expect((await app({ repo: others }).inject({ method: 'DELETE', url: answerUrl, headers })).statusCode).toBe(404);
    const gone = stickerRepo({ deleteAnswer: vi.fn(async () => false) });
    expect((await app({ repo: own, stickers: gone }).inject({ method: 'DELETE', url: answerUrl, headers })).json().error.code).toBe('ANSWER_NOT_FOUND');
  });

  it('checks answers like comments, tells the author and limits them', async () => {
    const answer = (setup: Setup, body: unknown = 'Beine!') => app(setup).inject({
      method: 'POST', url: `/v1/social/stories/${storyId}/question/answers`, headers, payload: { body },
    });
    const repo = repository({ getStory: vi.fn(async () => pollRow()) });
    const notify = vi.fn();
    const push = notifier();
    const published = await answer({ repo, notify, push });
    expect(published.statusCode).toBe(201);
    expect(published.json().answer.status).toBe('published');
    expect(notify).toHaveBeenCalledWith({ type: 'story_answer', actorId: me.id, recipientId: authorId, storyId });
    expect(push.notifyModerationQueued).not.toHaveBeenCalled();

    const heldNotify = vi.fn();
    const heldPush = notifier();
    const pending = await answer({ repo, mod: moderation(held), notify: heldNotify, push: heldPush });
    expect(pending.json().answer.status).toBe('pending_review');
    expect(heldNotify).not.toHaveBeenCalled();
    expect(heldPush.notifyModerationQueued).toHaveBeenCalledWith('pending_review');

    expect((await answer({ repo: repository({ getStory: vi.fn(async () => pollRow({ my_answer_count: 3 })) }) })).json().error.code).toBe('ANSWER_LIMIT');
    expect((await answer({ repo: repository({ getStory: vi.fn(async () => pollRow({ author_id: me.id })) }) })).statusCode).toBe(400);
    expect((await answer({})).json().error.code).toBe('STICKER_NOT_FOUND');
    expect((await answer({ repo }, 'x'.repeat(201))).statusCode).toBe(400);
    expect((await answer({ repo }, '   ')).statusCode).toBe(400);
  });

  it('puts held answers into the admin queue and announces approved ones', async () => {
    const stickers = stickerRepo({
      listAnswerQueue: vi.fn(async () => [{ id: uploadId, body: 'böse', author_id: me.id, author_username: 'alpha', author_avatar_path: null, created_at: 't', story_id: storyId, story_author_id: authorId, categories: ['word_filter'] }]),
      countAnswerQueue: vi.fn(async () => 1),
    });
    const queue = await adminApp(repository(), storage(), stickers).inject({ method: 'GET', url: '/v1/admin/social/moderation', headers: adminHeaders });
    expect(queue.json().open_count).toBe(1);
    expect(queue.json().items).toEqual([{
      id: uploadId, target_type: 'story_answer', moderation_status: 'pending_review', owner: { id: me.id, username: 'alpha' },
      body: 'böse', story_id: storyId, categories: ['word_filter'], created_at: 't',
    }]);

    const notify = vi.fn();
    const approved = await adminApp(repository(), storage(), stickers, notify).inject({
      method: 'PATCH', url: `/v1/admin/social/moderation/${uploadId}`, headers: adminHeaders, payload: { target_type: 'story_answer', action: 'approve' },
    });
    expect(approved.json().item).toEqual({ id: uploadId, target_type: 'story_answer', moderation_status: 'approved' });
    expect(stickers.applyAnswerDecision).toHaveBeenCalledWith(uploadId, admin.id, 'approve', null);
    expect(notify).toHaveBeenCalledWith({ type: 'story_answer', actorId: me.id, recipientId: authorId, storyId });

    const gone = stickerRepo({ applyAnswerDecision: vi.fn(async () => null) });
    expect((await adminApp(repository(), storage(), gone).inject({
      method: 'PATCH', url: `/v1/admin/social/moderation/${uploadId}`, headers: adminHeaders, payload: { target_type: 'story_answer', action: 'remove' },
    })).statusCode).toBe(404);
    expect((await adminApp(repository(), storage(), stickers).inject({
      method: 'PATCH', url: `/v1/admin/social/moderation/${uploadId}`, headers, payload: { target_type: 'story_answer', action: 'approve' },
    })).statusCode).toBe(403);
  });
});

describe('S22b: caption and new stickers', () => {
  const at = { x: 0.5, y: 0.5 };
  const future = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
  const quiz = { type: 'quiz', question: 'Wie viele Sätze?', options: ['3', '4', '5'], correct: 1, ...at };
  const slider = { type: 'slider', question: 'Wie hart war es?', emoji: '🔥', ...at };
  const create = (setup: Setup, overlays: unknown[]) => app(setup).inject({
    method: 'POST', url: '/v1/social/stories', headers, payload: { upload_id: uploadId, overlays },
  });
  const quizRow = (overrides: Partial<StoryRow> = {}) => storyRow({
    overlays: [{ ...quiz, scale: 1, rotation: 0 } as StoryRow['overlays'][number], { ...slider, scale: 1, rotation: 0 } as StoryRow['overlays'][number]],
    ...overrides,
  });

  it('accepts caption, hashtag, countdown, link, location, quiz and slider', async () => {
    const repo = repository();
    const response = await create({ repo }, [
      { type: 'caption', text: 'Neuer PR heute!' },
      { type: 'hashtag', tag: 'Beintag_2026', ...at },
      { type: 'hashtag', tag: 'Kraftsport', ...at },
      { type: 'countdown', title: 'Wettkampf', ends_at: future, ...at },
      { type: 'link', url: 'Example.com/plan?x=1#top', label: 'Mein Plan', ...at },
      { type: 'location', name: 'McFit Mitte', locality: 'Berlin', ...at },
      quiz,
      slider,
    ]);
    expect(response.statusCode).toBe(201);
    const stored = (repo.createStory as ReturnType<typeof vi.fn>).mock.calls[0]![0].overlays;
    expect(stored.find((layer: { type: string }) => layer.type === 'link')).toEqual(expect.objectContaining({ url: 'https://example.com/plan?x=1', label: 'Mein Plan' }));
  });

  it('refuses unsafe links and broken stickers', async () => {
    const link = (url: string) => ({ type: 'link', url, ...at });
    const bad: unknown[][] = [
      [link('http://example.com')],
      [link('javascript:alert(1)')],
      [link('https://user:pw@example.com')],
      [link('https://192.168.0.1/x')],
      [link('https://localhost/x')],
      [link('https://bit.ly/abc')],
      [link('https://www.pornhub.com')],
      [link('https://example.com:8080')],
      [link('https://intranet')],
      [link('https://a.com'), link('https://b.com')],
      [{ type: 'caption', text: 'a' }, { type: 'caption', text: 'b' }],
      [{ type: 'caption', text: 'x'.repeat(301) }],
      [{ type: 'hashtag', tag: 'mit leerzeichen', ...at }],
      [{ type: 'hashtag', tag: '#doppelt', ...at }],
      Array.from({ length: 11 }, () => ({ type: 'hashtag', tag: 'gym', ...at })),
      [{ type: 'countdown', title: 'Vorbei', ends_at: '2020-01-01T00:00:00Z', ...at }],
      [{ type: 'countdown', title: 'Zu weit', ends_at: new Date(Date.now() + 400 * 86400000).toISOString(), ...at }],
      [{ type: 'countdown', title: 'Kein Datum', ends_at: 'morgen', ...at }],
      [{ ...quiz, correct: 3 }],
      [{ ...quiz, options: ['1', '2', '3', '4', '5'] }],
      [quiz, quiz],
      [{ type: 'location', name: '', ...at }],
      [{ type: 'location', name: 'Ort', lat: 52.5, ...at }],
    ];
    for (const overlays of bad) {
      expect((await create({}, overlays)).statusCode, JSON.stringify(overlays).slice(0, 80)).toBe(400);
    }
  });

  it('checks every new text with the overlay check', () => {
    expect(overlayText([
      { type: 'caption', text: 'Unterschrift' },
      { type: 'hashtag', tag: 'gym', x: 0, y: 0, scale: 1, rotation: 0 },
      { type: 'link', url: 'https://example.com/', label: 'Plan', x: 0, y: 0, scale: 1, rotation: 0 },
      { type: 'location', name: 'Park', locality: 'Köln', x: 0, y: 0, scale: 1, rotation: 0 },
      { type: 'quiz', question: 'Q', options: ['A', 'B'], correct: 0, x: 0, y: 0, scale: 1, rotation: 0 },
    ])).toBe('Unterschrift\n#gym\nPlan\nhttps://example.com/\nPark, Köln\nQ\nA\nB');
  });

  it('hides the right quiz answer until the viewer answered', async () => {
    const before = await app({ repo: repository({ listActiveStories: vi.fn(async () => [quizRow()]) }) })
      .inject({ method: 'GET', url: `/v1/social/users/${authorId}/stories`, headers });
    const story = before.json().stories[0];
    expect(story.overlays.find((layer: { type: string }) => layer.type === 'quiz').correct).toBeUndefined();
    expect(story.quiz).toEqual({ my_answer: null, correct: null, results: null });
    expect(story.slider).toEqual({ my_value: null, average: null, count: null });

    const after = await app({ repo: repository({ listActiveStories: vi.fn(async () => [quizRow({ my_quiz_answer: 0, my_slider_value: 80, slider_average: 64, slider_count: 5 })]) }) })
      .inject({ method: 'GET', url: `/v1/social/users/${authorId}/stories`, headers });
    const answered = after.json().stories[0];
    expect(answered.overlays.find((layer: { type: string }) => layer.type === 'quiz').correct).toBe(1);
    expect(answered.quiz).toEqual({ my_answer: 0, correct: 1, results: null });
    expect(answered.slider).toEqual({ my_value: 80, average: 64, count: null });

    const own = await app({ repo: repository({ listActiveStories: vi.fn(async () => [quizRow({ author_id: me.id, quiz_counts: { 1: 3, 2: 1 }, slider_average: 70, slider_count: 2 })]) }) })
      .inject({ method: 'GET', url: `/v1/social/users/${me.id}/stories`, headers });
    expect(own.json().stories[0].quiz).toEqual({ my_answer: null, correct: 1, results: { counts: [0, 3, 1], total: 4 } });
    expect(own.json().stories[0].slider).toEqual({ my_value: null, average: 70, count: 2 });
  });

  it('answers quiz and slider once, only on visible stories of others', async () => {
    const stickers = stickerRepo();
    const repo = repository({ getStory: vi.fn(async () => quizRow({ slider_average: 50, slider_count: 1 })) });
    const quizAnswer = await app({ repo, stickers }).inject({ method: 'PUT', url: `/v1/social/stories/${storyId}/quiz/answer`, headers, payload: { option: 2 } });
    expect(quizAnswer.json()).toEqual({ my_answer: 2, correct: 1 });
    expect(stickers.respond).toHaveBeenCalledWith(storyId, me.id, 'quiz', 2);
    const sliderVote = await app({ repo, stickers }).inject({ method: 'PUT', url: `/v1/social/stories/${storyId}/slider/vote`, headers, payload: { value: 90 } });
    expect(sliderVote.json()).toEqual({ my_value: 90, average: 70 });

    expect((await app({ repo }).inject({ method: 'PUT', url: `/v1/social/stories/${storyId}/quiz/answer`, headers, payload: { option: 3 } })).statusCode).toBe(400);
    const twice = await app({ repo, stickers: stickerRepo({ respond: vi.fn(async () => false) }) })
      .inject({ method: 'PUT', url: `/v1/social/stories/${storyId}/quiz/answer`, headers, payload: { option: 0 } });
    expect(twice.json().error.code).toBe('ALREADY_VOTED');
    const ownRepo = repository({ getStory: vi.fn(async () => quizRow({ author_id: me.id })) });
    expect((await app({ repo: ownRepo }).inject({ method: 'PUT', url: `/v1/social/stories/${storyId}/slider/vote`, headers, payload: { value: 5 } })).statusCode).toBe(400);
    const noQuiz = await app().inject({ method: 'PUT', url: `/v1/social/stories/${storyId}/quiz/answer`, headers, payload: { option: 0 } });
    expect(noQuiz.json().error.code).toBe('STICKER_NOT_FOUND');
    const hidden = await app({ repo, follows: followRepo(profile({ is_private: true })) })
      .inject({ method: 'PUT', url: `/v1/social/stories/${storyId}/slider/vote`, headers, payload: { value: 5 } });
    expect(hidden.statusCode).toBe(404);
  });

  it('lists quiz and slider answers for the author only', async () => {
    const stickers = stickerRepo({ listResponses: vi.fn(async () => [{ id: authorId, username: 'bravo', avatar_path: null, value: 1, answered_at: '2026-12-11 10:00:00+00' }]) });
    const own = repository({ getStory: vi.fn(async () => quizRow({ author_id: me.id })) });
    const listed = await app({ repo: own, stickers }).inject({ method: 'GET', url: `/v1/social/stories/${storyId}/responses?sticker=quiz`, headers });
    expect(listed.json()).toEqual({ responders: [{ id: authorId, username: 'bravo', avatar_url: null, value: 1, answered_at: '2026-12-11 10:00:00+00' }], next_cursor: null });
    const foreign = await app({ repo: repository({ getStory: vi.fn(async () => quizRow()) }), stickers })
      .inject({ method: 'GET', url: `/v1/social/stories/${storyId}/responses?sticker=slider`, headers });
    expect(foreign.statusCode).toBe(404);
  });
});

describe('S22g: more fonts and text animations', () => {
  const at = { x: 0.5, y: 0.5 };
  const create = (setup: Setup, overlays: unknown[]) => app(setup).inject({
    method: 'POST', url: '/v1/social/stories', headers, payload: { upload_id: uploadId, overlays },
  });

  it('accepts the new fonts and animations and keeps them', async () => {
    const repo = repository();
    const response = await create({ repo }, [
      { type: 'text', text: 'Leg day', font: 'script', animation: 'typewriter', ...at },
      { type: 'text', text: 'PR!', font: 'neon', animation: 'pulse', ...at },
      { type: 'text', text: 'Ohne Animation', font: 'condensed', ...at },
    ]);
    expect(response.statusCode).toBe(201);
    const stored = (repo.createStory as ReturnType<typeof vi.fn>).mock.calls[0]![0].overlays;
    expect(stored[0]).toEqual(expect.objectContaining({ font: 'script', animation: 'typewriter' }));
    expect(stored[1]).toEqual(expect.objectContaining({ font: 'neon', animation: 'pulse' }));
    // Older apps send no animation: nothing is added.
    expect(stored[2]).not.toHaveProperty('animation');
  });

  it('refuses unknown fonts and animations', async () => {
    for (const layer of [
      { type: 'text', text: 'x', font: 'comic-sans', ...at },
      { type: 'text', text: 'x', animation: 'explode', ...at },
      { type: 'emoji', emoji: '🔥', animation: 'pulse', ...at },
    ]) {
      const response = await create({ repo: repository() }, [layer]);
      expect(response.statusCode).toBe(400);
    }
  });
});

describe('S22g: photo stickers on video stories', () => {
  const at = { x: 0.4, y: 0.3 };
  const photoA = 'abababab-abab-4bab-8bab-abababababab';
  const photoB = 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd';
  const photo = (id: string, extra: Record<string, unknown> = {}) => ({ type: 'photo', upload_id: id, shape: 'circle', ratio: 1.2, ...at, ...extra });
  const create = (setup: Setup, overlays: unknown[]) => app(setup).inject({
    method: 'POST', url: '/v1/social/stories', headers, payload: { upload_id: uploadId, overlays },
  });

  it('passes the sticker uploads to the repository and stores the layer', async () => {
    const repo = repository();
    const response = await create({ repo }, [photo(photoA), photo(photoB, { shape: 'heart' }), { type: 'text', text: 'Hi', ...at }]);
    expect(response.statusCode).toBe(201);
    const input = (repo.createStory as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(input.photoUploadIds).toEqual([photoA, photoB]);
    expect(input.overlays[0]).toEqual({ type: 'photo', upload_id: photoA, shape: 'circle', ratio: 1.2, x: 0.4, y: 0.3, scale: 1, rotation: 0 });
  });

  it('refuses too many, doubled, foreign-shaped or story-media stickers', async () => {
    const ids = ['11111111-aaaa-4aaa-8aaa-000000000001', '11111111-aaaa-4aaa-8aaa-000000000002', '11111111-aaaa-4aaa-8aaa-000000000003',
      '11111111-aaaa-4aaa-8aaa-000000000004', '11111111-aaaa-4aaa-8aaa-000000000005', '11111111-aaaa-4aaa-8aaa-000000000006'];
    for (const overlays of [
      ids.map((id) => photo(id)),
      [photo(photoA), photo(photoA)],
      [photo(uploadId)],
      [photo('not-a-uuid')],
      [photo(photoA, { shape: 'star' })],
      [photo(photoA, { ratio: 5 })],
      [photo(photoA, { url: 'https://evil.example/x.jpg' })],
    ]) {
      const repo = repository();
      const response = await create({ repo }, overlays);
      expect(response.statusCode).toBe(400);
      expect(repo.createStory).not.toHaveBeenCalled();
    }
  });

  it('maps an unusable or blocked sticker upload to the media error', async () => {
    for (const reason of ['invalid_upload', 'blocked_media'] as const) {
      const repo = repository({ createStory: vi.fn(async () => ({ ok: false as const, reason })) });
      const response = await create({ repo }, [photo(photoA)]);
      expect(response.statusCode).toBe(422);
      expect(response.json().error.code).toBe('POST_MEDIA_INVALID');
    }
  });

  it('gives viewers a signed link instead of the upload id and drops removed stickers', async () => {
    const row = storyRow({
      kind: 'video', object_key: 'social/v.mp4', display_key: null, thumb_key: null, poster_key: 'social/p.jpg',
      overlays: [photo(photoA, { scale: 1, rotation: 0 }), photo(photoB, { scale: 1, rotation: 0 })] as StoryRow['overlays'],
      photo_keys: { [photoA]: 'social/a_d.jpg' },
    });
    const repo = repository({ listActiveStories: vi.fn(async () => [row]) });
    const response = await app({ repo }).inject({ method: 'GET', url: `/v1/social/users/${authorId}/stories`, headers });
    expect(response.statusCode).toBe(200);
    const overlays = response.json().stories[0].overlays;
    expect(overlays).toEqual([{ type: 'photo', url: 'https://r2/get/social/a_d.jpg', shape: 'circle', ratio: 1.2, x: 0.4, y: 0.3, scale: 1, rotation: 0 }]);
    expect(JSON.stringify(response.json())).not.toContain(photoA);
  });

  it('shows the stickers in the admin queue and deletes their files with the story', async () => {
    const queueRepo = repository({
      listQueue: vi.fn(async () => [{
        ...storyRow({ status: 'pending_review', kind: 'video', object_key: 'social/v.mp4', display_key: null, thumb_key: null, poster_key: 'social/p.jpg', photo_keys: { [photoA]: 'social/a_d.jpg' } }),
        upload_id: uploadId, categories: [],
      }]),
      countQueue: vi.fn(async () => 1),
    });
    const queue = await adminApp(queueRepo).inject({ method: 'GET', url: '/v1/admin/social/moderation', headers: adminHeaders });
    expect(queue.json().items[0].preview_urls).toEqual(['https://r2/get/social/p.jpg', 'https://r2/get/social/a_d.jpg']);

    const store = storage();
    const repo = repository({
      deleteStory: vi.fn(async () => ({
        object_key: 'social/v.mp4', display_key: null, thumb_key: null,
        stickers: [{ object_key: 'social/a.jpg', display_key: 'social/a_d.jpg', thumb_key: null }],
      })),
    });
    expect((await app({ repo, store }).inject({ method: 'DELETE', url: `/v1/social/stories/${storyId}`, headers })).statusCode).toBe(204);
    expect(store.deleteObject).toHaveBeenCalledWith('social/v.mp4');
    expect(store.deleteObject).toHaveBeenCalledWith('social/a.jpg');
    expect(store.deleteObject).toHaveBeenCalledWith('social/a_d.jpg');
  });
});

describe('S22h: shapes', () => {
  const at = { x: 0.5, y: 0.5 };
  const create = (setup: Setup, overlays: unknown[]) => app(setup).inject({
    method: 'POST', url: '/v1/social/stories', headers, payload: { upload_id: uploadId, overlays },
  });

  it('accepts every shape, filled or as an outline, and keeps it', async () => {
    const repo = repository();
    const shapes = ['square', 'circle', 'heart', 'star', 'arrow', 'line'].map((shape, index) => ({
      type: 'shape', shape, color: '#E7C98A', style: index % 2 ? 'outline' : 'fill', ...at, rotation: 15,
    }));
    const response = await create({ repo }, shapes);
    expect(response.statusCode).toBe(201);
    const stored = (repo.createStory as ReturnType<typeof vi.fn>).mock.calls[0]![0].overlays;
    expect(stored[1]).toEqual({ type: 'shape', shape: 'circle', color: '#E7C98A', style: 'outline', x: 0.5, y: 0.5, scale: 1, rotation: 15 });
    expect(overlayText(stored)).toBe('');
  });

  it('refuses unknown shapes, colours and extra fields', async () => {
    for (const layer of [
      { type: 'shape', shape: 'triangle', ...at },
      { type: 'shape', shape: 'square', color: 'red', ...at },
      { type: 'shape', shape: 'square', style: 'dashed', ...at },
      { type: 'shape', shape: 'square', text: 'versteckt', ...at },
    ]) {
      expect((await create({ repo: repository() }, [layer])).statusCode).toBe(400);
    }
  });
});
