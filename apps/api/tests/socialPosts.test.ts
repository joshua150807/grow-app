import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { CommunityNotifier } from '../src/modules/community/communityNotifier.js';
import type { MediaStorage } from '../src/modules/media/r2Storage.js';
import type { ModerationService } from '../src/modules/moderation/moderationService.js';
import type { ModerationOutcome } from '../src/modules/moderation/moderationTypes.js';
import type { FollowRepository, SocialProfileRow } from '../src/modules/social/followRepository.js';
import type { CommentRow, PostRepository, PostRow } from '../src/modules/social/postRepository.js';
import { createPostService, type TagNotification } from '../src/modules/social/postService.js';
import type { TagCandidateRow, TagRepository } from '../src/modules/social/tagRepository.js';
import type { SavedPostRepository } from '../src/modules/social/savedPostRepository.js';
import type { MusicService } from '../src/modules/music/musicService.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const authorId = '22222222-2222-4222-8222-222222222222';
const admin = { id: '33333333-3333-4333-8333-333333333333', email: null, role: 'authenticated' };
const postId = '44444444-4444-4444-8444-444444444444';
const uploadId = '55555555-5555-4555-8555-555555555555';
const commentId = '66666666-6666-4666-8666-666666666666';
const verify: AuthTokenVerifier = async (token) => (token === 'me' ? me : token === 'admin' ? admin : null);
const headers = { authorization: 'Bearer me' };
const adminHeaders = { authorization: 'Bearer admin' };

const approved: ModerationOutcome = { decision: 'approved', provider: 'openai', flagged: false, categories: [], scores: {}, error: null, attempts: 1 };
const held: ModerationOutcome = { decision: 'pending_review', provider: 'word_filter', flagged: true, categories: ['word_filter'], scores: null, error: null, attempts: 0 };

function postRow(overrides: Partial<PostRow> = {}): PostRow {
  return {
    id: postId,
    author_id: authorId,
    author_username: 'bravo',
    author_avatar_path: null,
    caption: 'Leg day',
    comments_enabled: true,
    status: 'published',
    created_at: '2026-12-09 10:00:00.123456+00',
    edited_at: null,
    like_count: 2,
    comment_count: 1,
    liked_by_me: false,
    media: [{
      upload_id: uploadId, position: 0, display_key: 'social/a_d.jpg', thumb_key: 'social/a_t.jpg', object_key: 'social/a.jpg',
      width: 1440, height: 1080, moderation_status: 'approved', kind: 'image' as const, duration_ms: null, poster_key: null,
    }],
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

function commentRow(overrides: Partial<CommentRow> = {}): CommentRow {
  return {
    id: commentId, post_id: postId, author_id: me.id, author_username: 'alpha', author_avatar_path: null,
    body: 'Stark!', status: 'published', created_at: '2026-12-09 10:05:00+00', ...overrides,
  };
}

function repository(overrides: Partial<PostRepository> = {}): PostRepository {
  return {
    assertCanAct: vi.fn(async () => undefined),
    countRecentPosts: vi.fn(async () => 0),
    createPost: vi.fn(async () => ({ ok: true as const, postId, status: 'published' as const })),
    getPost: vi.fn(async () => postRow()),
    listAuthorPosts: vi.fn(async () => []),
    countAuthorPosts: vi.fn(async () => 0),
    listFeed: vi.fn(async () => []),
    updatePost: vi.fn(async () => true),
    deletePost: vi.fn(async () => [{ object_key: 'social/a.jpg', display_key: 'social/a_d.jpg', thumb_key: 'social/a_t.jpg' }]),
    like: vi.fn(async () => true),
    unlike: vi.fn(async () => undefined),
    listLikers: vi.fn(async () => []),
    listComments: vi.fn(async () => []),
    countRecentComments: vi.fn(async () => 0),
    addComment: vi.fn(async (_post, _author, body, outcome) => commentRow({ body, status: outcome.decision === 'approved' ? 'published' : 'pending_review' })),
    getComment: vi.fn(async () => ({ ...commentRow(), post_author_id: authorId })),
    deleteComment: vi.fn(async () => undefined),
    listPostQueue: vi.fn(async () => []),
    listCommentQueue: vi.fn(async () => []),
    countQueues: vi.fn(async () => ({ posts: 0, comments: 0 })),
    applyPostDecision: vi.fn(async () => ({ author_id: authorId, files: [] })),
    applyCommentDecision: vi.fn(async () => true),
    removeReportedPost: vi.fn(async () => []),
    ...overrides,
  };
}

function followRepo(row: SocialProfileRow | null = profile()): FollowRepository {
  return { getProfile: vi.fn(async () => row) } as unknown as FollowRepository;
}

function tagRepository(overrides: Partial<TagRepository> = {}): TagRepository {
  return {
    candidatesById: vi.fn(async () => []),
    candidatesByUsername: vi.fn(async () => []),
    search: vi.fn(async () => []),
    replaceTags: vi.fn(async (_post, tags) => tags.map((tag: { user_id: string }) => tag.user_id)),
    removeTag: vi.fn(async () => true),
    replaceCaptionMentions: vi.fn(async (_post, _author, ids) => ids),
    addCommentMentions: vi.fn(async (_post, _comment, _author, ids) => ids),
    isTaggedOrMentioned: vi.fn(async () => false),
    postRecipients: vi.fn(async () => ({ tagged: [], mentioned: [] })),
    listTaggedPosts: vi.fn(async () => []),
    resolveUsername: vi.fn(async () => null),
    ...overrides,
  };
}

function candidate(overrides: Partial<TagCandidateRow> = {}): TagCandidateRow {
  return { id: authorId, username: 'bravo', avatar_path: null, blocked: false, tag_permission: 'everyone', follows_author: false, ...overrides };
}

function storage(): MediaStorage {
  return {
    createUploadUrl: vi.fn(), createReadUrl: vi.fn(async (key: string) => `https://r2/get/${key}`), headObject: vi.fn(), readPrefix: vi.fn(),
    getObject: vi.fn(), putObject: vi.fn(), deleteObject: vi.fn(async () => undefined), deletePrefix: vi.fn(),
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
  repo?: PostRepository; follows?: FollowRepository; store?: MediaStorage; mod?: ModerationService; push?: CommunityNotifier; socialEnabled?: boolean;
  tags?: TagRepository; notifyTags?: (event: TagNotification) => void;
  music?: MusicService | null; musicEnabled?: boolean;
};

function app({ repo = repository(), follows = followRepo(), store = storage(), mod = moderation(), push = notifier(), socialEnabled = true, tags = tagRepository(), notifyTags, music = null, musicEnabled = true }: Setup = {}) {
  return buildApp({
    authTokenVerifier: verify,
    socialEnabled,
    rateLimit: { disabled: true },
    communityNotifier: push,
    postService: createPostService({
      repository: repo,
      followRepository: follows,
      storage: store,
      moderation: mod,
      signAvatars: async () => new Map(),
      lookupRole: async (userId) => (userId === admin.id ? 'admin' : 'user'),
      tagRepository: tags,
      notifyTags,
      music,
      musicEnabled: () => musicEnabled,
    }),
  });
}

const ROUTES: Array<['GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', string]> = [
  ['POST', '/v1/social/posts'],
  ['GET', '/v1/social/feed'],
  ['GET', `/v1/social/profiles/${authorId}/posts`],
  ['GET', `/v1/social/posts/${postId}`],
  ['PATCH', `/v1/social/posts/${postId}`],
  ['DELETE', `/v1/social/posts/${postId}`],
  ['PUT', `/v1/social/posts/${postId}/like`],
  ['DELETE', `/v1/social/posts/${postId}/like`],
  ['GET', `/v1/social/posts/${postId}/likes`],
  ['PUT', `/v1/social/posts/${postId}/save`],
  ['DELETE', `/v1/social/posts/${postId}/save`],
  ['GET', '/v1/social/saved'],
  ['GET', `/v1/social/posts/${postId}/comments`],
  ['POST', `/v1/social/posts/${postId}/comments`],
  ['DELETE', `/v1/social/comments/${commentId}`],
];

const withBody = (method: string) => (method === 'POST' || method === 'PATCH' ? {} : undefined);

describe('social posts API', () => {
  it.each(ROUTES)('requires auth for %s %s', async (method, url) => {
    const response = await app().inject({ method, url, payload: withBody(method) });
    expect(response.statusCode).toBe(401);
  });

  it.each(ROUTES)('answers 404 for %s %s while SOCIAL_ENABLED is off', async (method, url) => {
    const repo = repository();
    const response = await app({ repo, socialEnabled: false }).inject({ method, url, headers, payload: withBody(method) });
    expect(response.statusCode).toBe(404);
    expect(repo.getPost).not.toHaveBeenCalled();
  });

  it('creates a post, moderates the caption and returns signed media', async () => {
    const repo = repository({ getPost: vi.fn(async () => postRow({ author_id: me.id })) });
    const mod = moderation();
    const response = await app({ repo, mod }).inject({
      method: 'POST', url: '/v1/social/posts', headers, payload: { upload_ids: [uploadId], caption: '  Leg day  ' },
    });
    expect(response.statusCode).toBe(201);
    expect(mod.moderateText).toHaveBeenCalledWith('Leg day');
    expect(repo.createPost).toHaveBeenCalledWith({ authorId: me.id, uploadIds: [uploadId], caption: 'Leg day', commentsEnabled: true, location: null, music: null, captionOutcome: approved });
    expect(response.json().post).toMatchObject({
      id: postId, is_own: true, status: 'published',
      media: [{ id: uploadId, url: 'https://r2/get/social/a_d.jpg', thumb_url: 'https://r2/get/social/a_t.jpg', width: 1440 }],
    });
  });

  it('saves and plays the music of a post (S17c)', async () => {
    const trackId = '77777777-7777-4777-8777-777777777777';
    const clip = { track_id: trackId, start_ms: 3000, duration_ms: 12_000 };
    const music = {
      list: vi.fn(), genres: vi.fn(), adminList: vi.fn(), adminUpdate: vi.fn(), resolveClips: vi.fn(),
      checkClip: vi.fn(async () => undefined),
      recordUse: vi.fn(async () => undefined),
    } satisfies MusicService;
    const withMusic = postRow({
      author_id: me.id,
      music: { track_id: trackId, title: 'Morning Run', artist: 'Grow Studio', attribution: null, audio_key: 'music/run.m4a', start_ms: 3000, duration_ms: 12_000 },
    });
    const repo = repository({ getPost: vi.fn(async () => withMusic) });
    const response = await app({ repo, music }).inject({ method: 'POST', url: '/v1/social/posts', headers, payload: { upload_ids: [uploadId], music: clip } });
    expect(response.statusCode).toBe(201);
    expect(music.checkClip).toHaveBeenCalledWith(clip);
    expect(repo.createPost).toHaveBeenCalledWith(expect.objectContaining({ music: clip }));
    expect(music.recordUse).toHaveBeenCalledWith(trackId);
    expect(response.json().post.music).toEqual({
      track_id: trackId, title: 'Morning Run', artist: 'Grow Studio', attribution: null, url: 'https://r2/get/music/run.m4a', start_ms: 3000, duration_ms: 12_000,
    });

    // Kill switch: published without music, nothing plays.
    const offRepo = repository({ getPost: vi.fn(async () => withMusic) });
    const off = await app({ repo: offRepo, music, musicEnabled: false }).inject({ method: 'POST', url: '/v1/social/posts', headers, payload: { upload_ids: [uploadId], music: clip } });
    expect(offRepo.createPost).toHaveBeenCalledWith(expect.objectContaining({ music: null }));
    expect(off.json().post.music).toBeNull();
    expect(music.checkClip).toHaveBeenCalledTimes(1);
  });

  it('skips the text check for an empty caption and alerts admins for held posts', async () => {
    const repo = repository({ getPost: vi.fn(async () => postRow({ author_id: me.id, status: 'pending_review' })) });
    const mod = moderation();
    const push = notifier();
    await app({ repo, mod, push }).inject({ method: 'POST', url: '/v1/social/posts', headers, payload: { upload_ids: [uploadId] } });
    expect(mod.moderateText).not.toHaveBeenCalled();
    expect(push.notifyModerationQueued).toHaveBeenCalledWith('pending_review');
  });

  it.each([
    [{ upload_ids: [] }],
    [{ upload_ids: Array.from({ length: 11 }, () => uploadId) }],
    [{ upload_ids: [uploadId, uploadId] }],
    [{ upload_ids: [uploadId], caption: 'x'.repeat(2201) }],
    [{ upload_ids: ['nope'] }],
  ])('validates new posts %#', async (payload) => {
    const repo = repository();
    const response = await app({ repo }).inject({ method: 'POST', url: '/v1/social/posts', headers, payload });
    expect(response.statusCode).toBe(400);
    expect(repo.createPost).not.toHaveBeenCalled();
  });

  it('maps unusable uploads and the daily limit', async () => {
    const blocked = repository({ createPost: vi.fn(async () => ({ ok: false as const, reason: 'blocked_media' as const })) });
    const response = await app({ repo: blocked }).inject({ method: 'POST', url: '/v1/social/posts', headers, payload: { upload_ids: [uploadId] } });
    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe('POST_MEDIA_INVALID');

    const busy = repository({ countRecentPosts: vi.fn(async () => 20) });
    const limited = await app({ repo: busy }).inject({ method: 'POST', url: '/v1/social/posts', headers, payload: { upload_ids: [uploadId] } });
    expect(limited.statusCode).toBe(429);
    expect(busy.createPost).not.toHaveBeenCalled();
  });

  it.each([
    ['private profile, not following', profile({ is_private: true }), postRow()],
    ['blocked by me', profile({ blocked_by_me: true }), postRow()],
    ['author blocked me (profile hidden)', null, postRow()],
    ['post under review', profile(), postRow({ status: 'pending_review' })],
    ['removed post', profile(), postRow({ status: 'removed' })],
  ])('hides posts: %s', async (_name, profileRow, row) => {
    const repo = repository({ getPost: vi.fn(async () => row) });
    const server = app({ repo, follows: followRepo(profileRow) });
    for (const [method, url] of [['GET', `/v1/social/posts/${postId}`], ['GET', `/v1/social/posts/${postId}/comments`], ['PUT', `/v1/social/posts/${postId}/like`]] as const) {
      const response = await server.inject({ method, url, headers });
      expect(response.statusCode).toBe(404);
    }
    expect(repo.like).not.toHaveBeenCalled();
  });

  it('shows posts on private profiles to accepted followers and own held posts to the author', async () => {
    const follower = await app({ follows: followRepo(profile({ is_private: true, follow_status: 'accepted' })) })
      .inject({ method: 'GET', url: `/v1/social/posts/${postId}`, headers });
    expect(follower.statusCode).toBe(200);

    const own = repository({ getPost: vi.fn(async () => postRow({ author_id: me.id, status: 'pending_review' })) });
    const response = await app({ repo: own, follows: followRepo(null) }).inject({ method: 'GET', url: `/v1/social/posts/${postId}`, headers });
    expect(response.json().post).toMatchObject({ status: 'pending_review', is_own: true });
  });

  it('answers 403 for the grid of a private profile and includes held posts only for the owner', async () => {
    const closed = await app({ follows: followRepo(profile({ is_private: true })) })
      .inject({ method: 'GET', url: `/v1/social/profiles/${authorId}/posts`, headers });
    expect(closed.statusCode).toBe(403);

    const repo = repository();
    await app({ repo }).inject({ method: 'GET', url: `/v1/social/profiles/${me.id}/posts`, headers });
    expect(repo.listAuthorPosts).toHaveBeenCalledWith(me.id, true, null, 25);
    await app({ repo }).inject({ method: 'GET', url: `/v1/social/profiles/${authorId}/posts`, headers });
    expect(repo.listAuthorPosts).toHaveBeenLastCalledWith(authorId, false, null, 25);
  });

  it('lets only the author edit and delete, and deletes the files', async () => {
    const notMine = await app().inject({ method: 'PATCH', url: `/v1/social/posts/${postId}`, headers, payload: { caption: 'x' } });
    expect(notMine.statusCode).toBe(404);

    const repo = repository({ getPost: vi.fn(async () => postRow({ author_id: me.id })), deletePost: vi.fn(async () => null) });
    const missing = await app({ repo }).inject({ method: 'DELETE', url: `/v1/social/posts/${postId}`, headers });
    expect(missing.statusCode).toBe(404);

    const store = storage();
    const mine = repository({ getPost: vi.fn(async () => postRow({ author_id: me.id })) });
    const deleted = await app({ repo: mine, store }).inject({ method: 'DELETE', url: `/v1/social/posts/${postId}`, headers });
    expect(deleted.statusCode).toBe(204);
    expect(store.deleteObject).toHaveBeenCalledWith('social/a_d.jpg');
    expect(store.deleteObject).toHaveBeenCalledWith('social/a_t.jpg');
  });

  it('re-moderates only a changed caption', async () => {
    const repo = repository({ getPost: vi.fn(async () => postRow({ author_id: me.id })) });
    const mod = moderation(held);
    await app({ repo, mod }).inject({ method: 'PATCH', url: `/v1/social/posts/${postId}`, headers, payload: { caption: 'Leg day', comments_enabled: false } });
    expect(mod.moderateText).not.toHaveBeenCalled();
    expect(repo.updatePost).toHaveBeenCalledWith(postId, me.id, { caption: undefined, commentsEnabled: false }, null);

    await app({ repo, mod }).inject({ method: 'PATCH', url: `/v1/social/posts/${postId}`, headers, payload: { caption: 'bad' } });
    expect(repo.updatePost).toHaveBeenLastCalledWith(postId, me.id, { caption: 'bad', commentsEnabled: undefined }, held);
  });

  it('likes once, does not push likes and reports the new count', async () => {
    const push = notifier();
    const response = await app({ push }).inject({ method: 'PUT', url: `/v1/social/posts/${postId}/like`, headers });
    expect(response.json()).toEqual({ liked: true, like_count: 3 });
    expect(push.notifySocialActivity).toHaveBeenCalledWith({ type: 'like', actorId: me.id, recipientId: authorId, postId });

    const unlike = await app({ repo: repository({ getPost: vi.fn(async () => postRow({ liked_by_me: true })) }) })
      .inject({ method: 'DELETE', url: `/v1/social/posts/${postId}/like`, headers });
    expect(unlike.json()).toEqual({ liked: false, like_count: 1 });
  });

  it('comments: moderated, pushed to the author when published, queued when held', async () => {
    const push = notifier();
    const ok = await app({ push }).inject({ method: 'POST', url: `/v1/social/posts/${postId}/comments`, headers, payload: { body: ' Stark! ' } });
    expect(ok.statusCode).toBe(201);
    expect(ok.json().comment).toMatchObject({ body: 'Stark!', status: 'published', can_delete: true });
    expect(push.notifySocialActivity).toHaveBeenCalledWith(expect.objectContaining({ type: 'comment', recipientId: authorId }));

    const heldPush = notifier();
    const pending = await app({ push: heldPush, mod: moderation(held) }).inject({ method: 'POST', url: `/v1/social/posts/${postId}/comments`, headers, payload: { body: 'bad' } });
    expect(pending.json().comment.status).toBe('pending_review');
    expect(heldPush.notifyModerationQueued).toHaveBeenCalledWith('pending_review');
    expect(heldPush.notifySocialActivity).not.toHaveBeenCalled();
  });

  it('refuses comments when they are off, too long or too fast', async () => {
    const off = await app({ repo: repository({ getPost: vi.fn(async () => postRow({ comments_enabled: false })) }) })
      .inject({ method: 'POST', url: `/v1/social/posts/${postId}/comments`, headers, payload: { body: 'Hi' } });
    expect(off.statusCode).toBe(403);
    const long = await app().inject({ method: 'POST', url: `/v1/social/posts/${postId}/comments`, headers, payload: { body: 'x'.repeat(1001) } });
    expect(long.statusCode).toBe(400);
    const fast = await app({ repo: repository({ countRecentComments: vi.fn(async () => 30) }) })
      .inject({ method: 'POST', url: `/v1/social/posts/${postId}/comments`, headers, payload: { body: 'Hi' } });
    expect(fast.statusCode).toBe(429);
  });

  it('lets the comment author or the post author delete a comment, nobody else', async () => {
    const repo = repository();
    expect((await app({ repo }).inject({ method: 'DELETE', url: `/v1/social/comments/${commentId}`, headers })).statusCode).toBe(204);
    const foreign = repository({ getComment: vi.fn(async () => ({ ...commentRow({ author_id: authorId }), post_author_id: authorId })) });
    expect((await app({ repo: foreign }).inject({ method: 'DELETE', url: `/v1/social/comments/${commentId}`, headers })).statusCode).toBe(404);
    expect(foreign.deleteComment).not.toHaveBeenCalled();
  });

  it('returns the feed with a cursor', async () => {
    const rows = Array.from({ length: 11 }, (_, index) => postRow({ id: `44444444-4444-4444-8444-4444444444${String(index).padStart(2, '0')}` }));
    const repo = repository({ listFeed: vi.fn(async () => rows) });
    const response = await app({ repo }).inject({ method: 'GET', url: '/v1/social/feed', headers });
    expect(response.json().posts).toHaveLength(10);
    expect(response.json().next_cursor).toEqual(expect.any(String));
  });
});

describe('admin moderation queue with posts and comments', () => {
  it('merges posts and comments into the queue', async () => {
    const repo = repository({
      listPostQueue: vi.fn(async () => [{ ...postRow({ status: 'pending_review' }), categories: ['word_filter'] }]),
      listCommentQueue: vi.fn(async () => [{ ...commentRow({ status: 'pending_review' }), post_author_id: authorId, categories: ['hate'] }]),
      countQueues: vi.fn(async () => ({ posts: 1, comments: 1 })),
    });
    const server = buildApp({
      authTokenVerifier: verify,
      rateLimit: { disabled: true },
      mediaUploadService: { listModerationQueue: vi.fn(async () => ({ items: [], open_count: 2 })) } as never,
      postService: createPostService({ repository: repo, followRepository: followRepo(), storage: storage(), moderation: moderation(), signAvatars: async () => new Map(), lookupRole: async () => 'admin', tagRepository: tagRepository() }),
      storyService: { listQueue: vi.fn(async () => ({ items: [], count: 0 })) } as never,
    });
    const response = await server.inject({ method: 'GET', url: '/v1/admin/social/moderation', headers: adminHeaders });
    expect(response.statusCode).toBe(200);
    expect(response.json().open_count).toBe(4);
    expect(response.json().items).toEqual([
      expect.objectContaining({ target_type: 'post', id: postId, caption: 'Leg day', preview_urls: ['https://r2/get/social/a_d.jpg'], categories: ['word_filter'] }),
      expect.objectContaining({ target_type: 'comment', id: commentId, body: 'Stark!', post_id: postId, categories: ['hate'] }),
    ]);
  });

  it('routes decisions by target type and refuses non-admins', async () => {
    const repo = repository();
    const server = app({ repo });
    const denied = await server.inject({ method: 'PATCH', url: `/v1/admin/social/moderation/${postId}`, headers, payload: { target_type: 'post', action: 'approve' } });
    expect(denied.statusCode).toBe(403);

    const post = await server.inject({ method: 'PATCH', url: `/v1/admin/social/moderation/${postId}`, headers: adminHeaders, payload: { target_type: 'post', action: 'remove', note: 'Spam' } });
    expect(post.json().item).toEqual({ id: postId, target_type: 'post', moderation_status: 'removed' });
    expect(repo.applyPostDecision).toHaveBeenCalledWith(postId, admin.id, 'remove', 'Spam');

    const comment = await server.inject({ method: 'PATCH', url: `/v1/admin/social/moderation/${commentId}`, headers: adminHeaders, payload: { target_type: 'comment', action: 'approve' } });
    expect(comment.statusCode).toBe(200);
    expect(repo.applyCommentDecision).toHaveBeenCalledWith(commentId, admin.id, 'approve', null);
  });
});

describe('video posts (S11)', () => {
  it('returns playable video, poster and duration, and the grid shows the poster', async () => {
    const video = {
      upload_id: uploadId, position: 0, display_key: 'social/a_v.mp4', thumb_key: 'social/p_t.jpg', object_key: 'social/a.mp4',
      width: 1080, height: 1920, moderation_status: 'approved', kind: 'video' as const, duration_ms: 12_345, poster_key: 'social/p_d.jpg',
    };
    const repo = repository({
      getPost: vi.fn(async () => postRow({ author_id: me.id, media: [video] })),
      listAuthorPosts: vi.fn(async () => [{ id: postId, status: 'published' as const, created_at: 't', media_count: 1, thumb_key: 'social/p_t.jpg', kind: 'video' as const }]),
    });
    const server = app({ repo });
    const post = (await server.inject({ method: 'GET', url: `/v1/social/posts/${postId}`, headers })).json().post;
    expect(post.media[0]).toMatchObject({
      kind: 'video', url: 'https://r2/get/social/a_v.mp4', thumb_url: 'https://r2/get/social/p_t.jpg', poster_url: 'https://r2/get/social/p_d.jpg', duration_seconds: 12.3,
    });
    const grid = (await server.inject({ method: 'GET', url: `/v1/social/profiles/${me.id}/posts`, headers })).json();
    expect(grid.posts[0]).toMatchObject({ kind: 'video', thumb_url: 'https://r2/get/social/p_t.jpg' });
  });
});

// S20: tags and @mentions
describe('social post tags and mentions', () => {
  const friendId = '77777777-7777-4777-8777-777777777777';
  const strangerId = '88888888-8888-4888-8888-888888888888';
  const blockedId = '99999999-9999-4999-8999-999999999999';

  const candidates = [
    candidate({ id: friendId, username: 'friend', tag_permission: 'following', follows_author: true }),
    candidate({ id: strangerId, username: 'stranger', tag_permission: 'following', follows_author: false }),
    candidate({ id: blockedId, username: 'blocked', blocked: true }),
    candidate({ id: authorId, username: 'bravo', tag_permission: 'off' }),
  ];

  it('keeps only allowed tags and mentions and announces published posts', async () => {
    const tags = tagRepository({
      candidatesById: vi.fn(async (_author, ids) => candidates.filter((row) => ids.includes(row.id))),
      candidatesByUsername: vi.fn(async (_author, names) => [...candidates, candidate({ id: me.id, username: 'alpha' })].filter((row) => names.includes(row.username))),
    });
    const notifyTags = vi.fn();
    const repo = repository({ getPost: vi.fn(async () => postRow({ author_id: me.id })) });
    const response = await app({ repo, tags, notifyTags }).inject({
      method: 'POST', url: '/v1/social/posts', headers,
      payload: {
        upload_ids: [uploadId],
        caption: 'Mit @friend und @Stranger, @alpha, a@friend.de, @bravo.',
        tags: [
          { user_id: friendId, position: 0, x: 0.5, y: 0.5 },
          { user_id: strangerId, position: 0, x: 0.1, y: 0.2 },
          { user_id: blockedId, position: 0, x: 0.3, y: 0.3 },
        ],
      },
    });
    expect(response.statusCode).toBe(201);
    expect(tags.candidatesByUsername).toHaveBeenCalledWith(me.id, ['friend', 'stranger', 'alpha', 'bravo']);
    expect(tags.replaceTags).toHaveBeenCalledWith(postId, [{ user_id: friendId, position: 0, x: 0.5, y: 0.5 }]);
    // Self and people whose setting says no are not mentioned.
    expect(tags.replaceCaptionMentions).toHaveBeenCalledWith(postId, me.id, [friendId]);
    expect(notifyTags).toHaveBeenCalledWith({ type: 'tag', actorId: me.id, recipientIds: [friendId], postId });
    // Tagged and mentioned: one push only.
    expect(notifyTags).toHaveBeenCalledTimes(1);
  });

  it('does not announce tags while the post waits for review, but after approval', async () => {
    const tags = tagRepository({
      candidatesById: vi.fn(async () => [candidates[0]!]),
      postRecipients: vi.fn(async () => ({ tagged: [friendId], mentioned: [friendId, strangerId] })),
    });
    const notifyTags = vi.fn();
    const repo = repository({
      createPost: vi.fn(async () => ({ ok: true as const, postId, status: 'pending_review' as const })),
      getPost: vi.fn(async () => postRow({ author_id: me.id, status: 'pending_review' })),
    });
    const server = app({ repo, tags, notifyTags });
    await server.inject({ method: 'POST', url: '/v1/social/posts', headers, payload: { upload_ids: [uploadId], tags: [{ user_id: friendId, position: 0, x: 0, y: 1 }] } });
    expect(tags.replaceTags).toHaveBeenCalled();
    expect(notifyTags).not.toHaveBeenCalled();

    const response = await server.inject({
      method: 'PATCH', url: `/v1/admin/social/moderation/${postId}`, headers: adminHeaders, payload: { target_type: 'post', action: 'approve' },
    });
    expect(response.statusCode).toBe(200);
    expect(notifyTags).toHaveBeenCalledWith({ type: 'tag', actorId: authorId, recipientIds: [friendId], postId });
    expect(notifyTags).toHaveBeenCalledWith({ type: 'mention', actorId: authorId, recipientIds: [strangerId], postId });
  });

  it('rejects tags on photos that are not part of the post', async () => {
    const response = await app().inject({
      method: 'POST', url: '/v1/social/posts', headers,
      payload: { upload_ids: [uploadId], tags: [{ user_id: friendId, position: 1, x: 0.5, y: 0.5 }] },
    });
    expect(response.statusCode).toBe(400);
    const outside = await app().inject({
      method: 'POST', url: '/v1/social/posts', headers,
      payload: { upload_ids: [uploadId], tags: [{ user_id: friendId, position: 0, x: 1.5, y: 0.5 }] },
    });
    expect(outside.statusCode).toBe(400);
  });

  it('replaces tags on edit and announces only new people', async () => {
    const tags = tagRepository({
      candidatesById: vi.fn(async () => [candidates[0]!]),
      replaceTags: vi.fn(async () => []),
    });
    const notifyTags = vi.fn();
    const repo = repository({ getPost: vi.fn(async () => postRow({ author_id: me.id })) });
    const response = await app({ repo, tags, notifyTags }).inject({
      method: 'PATCH', url: `/v1/social/posts/${postId}`, headers, payload: { tags: [{ user_id: friendId, position: 0, x: 0.2, y: 0.2 }] },
    });
    expect(response.statusCode).toBe(200);
    expect(repo.updatePost).not.toHaveBeenCalled();
    expect(tags.replaceTags).toHaveBeenCalledWith(postId, [{ user_id: friendId, position: 0, x: 0.2, y: 0.2 }]);
    expect(tags.replaceCaptionMentions).not.toHaveBeenCalled();
    expect(notifyTags).not.toHaveBeenCalled();

    const tooFar = await app({ repo, tags }).inject({
      method: 'PATCH', url: `/v1/social/posts/${postId}`, headers, payload: { tags: [{ user_id: friendId, position: 3, x: 0.2, y: 0.2 }] },
    });
    expect(tooFar.statusCode).toBe(400);
  });

  it('announces comment mentions only for published comments', async () => {
    const tags = tagRepository({ candidatesByUsername: vi.fn(async () => [candidates[0]!]) });
    const notifyTags = vi.fn();
    const server = app({ tags, notifyTags });
    const response = await server.inject({ method: 'POST', url: `/v1/social/posts/${postId}/comments`, headers, payload: { body: 'Schau mal @friend' } });
    expect(response.statusCode).toBe(201);
    expect(tags.addCommentMentions).toHaveBeenCalledWith(postId, commentId, me.id, [friendId]);
    expect(notifyTags).toHaveBeenCalledWith({ type: 'mention', actorId: me.id, recipientIds: [friendId], postId, commentId });

    const heldNotify = vi.fn();
    await app({ tags, notifyTags: heldNotify, mod: moderation(held) }).inject({ method: 'POST', url: `/v1/social/posts/${postId}/comments`, headers, payload: { body: 'Hey @friend' } });
    expect(heldNotify).not.toHaveBeenCalled();
  });

  it('returns tags with the post and lets tagged people open private posts', async () => {
    const row = postRow({ tags: [{ user_id: me.id, username: 'alpha', position: 0, x: 0.4, y: 0.6 }, { user_id: friendId, username: 'friend', position: 0, x: 0.1, y: 0.1 }] });
    const repo = repository({ getPost: vi.fn(async () => row) });
    const follows = followRepo(profile({ is_private: true }));
    const response = await app({ repo, follows }).inject({ method: 'GET', url: `/v1/social/posts/${postId}`, headers });
    expect(response.statusCode).toBe(200);
    expect(response.json().post.tags).toEqual([
      { user: { id: me.id, username: 'alpha' }, position: 0, x: 0.4, y: 0.6 },
      { user: { id: friendId, username: 'friend' }, position: 0, x: 0.1, y: 0.1 },
    ]);
    expect(response.json().post.tagged_me).toBe(true);

    // Mentioned only (no tag): the tag repository decides.
    const mentioned = tagRepository({ isTaggedOrMentioned: vi.fn(async () => true) });
    const ok = await app({ follows, tags: mentioned }).inject({ method: 'GET', url: `/v1/social/posts/${postId}`, headers });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().post.tagged_me).toBe(false);

    // Blocked by me: never.
    const blockedFollows = followRepo(profile({ is_private: true, blocked_by_me: true }));
    const denied = await app({ repo, follows: blockedFollows }).inject({ method: 'GET', url: `/v1/social/posts/${postId}`, headers });
    expect(denied.statusCode).toBe(404);
  });

  it('removes my own tag', async () => {
    const tags = tagRepository();
    const response = await app({ tags }).inject({ method: 'DELETE', url: `/v1/social/posts/${postId}/tags/me`, headers });
    expect(response.statusCode).toBe(204);
    expect(tags.removeTag).toHaveBeenCalledWith(postId, me.id);

    const missing = await app({ tags: tagRepository({ removeTag: vi.fn(async () => false) }) }).inject({ method: 'DELETE', url: `/v1/social/posts/${postId}/tags/me`, headers });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe('TAG_NOT_FOUND');
  });

  it('searches people to tag with their permission', async () => {
    const tags = tagRepository({ search: vi.fn(async () => candidates.slice(0, 2)) });
    const response = await app({ tags }).inject({ method: 'GET', url: '/v1/social/tags/search?q=fr', headers });
    expect(response.statusCode).toBe(200);
    expect(response.json().users).toEqual([
      { id: friendId, username: 'friend', avatar_url: null, can_tag: true },
      { id: strangerId, username: 'stranger', avatar_url: null, can_tag: false },
    ]);
    expect(tags.search).toHaveBeenCalledWith(me.id, 'fr', 20);
    const bad = await app({ tags }).inject({ method: 'GET', url: '/v1/social/tags/search?q=a%20b', headers });
    expect(bad.statusCode).toBe(400);
  });

  it('lists tagged posts unless the profile is private to me', async () => {
    const tags = tagRepository({
      listTaggedPosts: vi.fn(async () => [{ id: postId, status: 'published' as const, created_at: 't', tagged_at: '2026-12-09 10:00:00+00', media_count: 1, thumb_key: 'social/a_t.jpg', kind: 'image' as const }]),
    });
    const response = await app({ tags }).inject({ method: 'GET', url: `/v1/social/profiles/${authorId}/tagged`, headers });
    expect(response.statusCode).toBe(200);
    expect(response.json().posts[0]).toMatchObject({ id: postId, thumb_url: 'https://r2/get/social/a_t.jpg' });
    const hidden = await app({ tags, follows: followRepo(profile({ is_private: true })) }).inject({ method: 'GET', url: `/v1/social/profiles/${authorId}/tagged`, headers });
    expect(hidden.statusCode).toBe(403);
  });

  it('resolves @names to profiles', async () => {
    const tags = tagRepository({ resolveUsername: vi.fn(async () => ({ id: friendId, username: 'Friend' })) });
    const response = await app({ tags }).inject({ method: 'GET', url: '/v1/social/users/by-username/friend', headers });
    expect(response.json()).toEqual({ user: { id: friendId, username: 'Friend' } });
    const missing = await app().inject({ method: 'GET', url: '/v1/social/users/by-username/nobody', headers });
    expect(missing.statusCode).toBe(404);
  });
});

describe('post location (S22e)', () => {
  const place = { name: 'Gold Gym', locality: 'Berlin' };

  it('stores a place, checks it with the caption and returns it', async () => {
    const repo = repository({ getPost: vi.fn(async () => postRow({ author_id: me.id, location_name: 'Gold Gym', location_locality: 'Berlin' })) });
    const mod = moderation();
    const response = await app({ repo, mod }).inject({
      method: 'POST', url: '/v1/social/posts', headers, payload: { upload_ids: [uploadId], caption: 'Leg day', location: { name: ' Gold Gym ', locality: 'Berlin' } },
    });
    expect(response.statusCode).toBe(201);
    expect(mod.moderateText).toHaveBeenCalledWith('Leg day\nGold Gym, Berlin');
    expect(repo.createPost).toHaveBeenCalledWith(expect.objectContaining({ location: place, captionOutcome: approved }));
    expect(response.json().post.location).toEqual(place);
  });

  it('checks a place without caption and holds the post when it is flagged', async () => {
    const repo = repository({ getPost: vi.fn(async () => postRow({ author_id: me.id, caption: '' })) });
    const mod = moderation(held);
    await app({ repo, mod }).inject({ method: 'POST', url: '/v1/social/posts', headers, payload: { upload_ids: [uploadId], location: { name: 'Bad place' } } });
    expect(mod.moderateText).toHaveBeenCalledWith('Bad place');
    expect(repo.createPost).toHaveBeenCalledWith(expect.objectContaining({ location: { name: 'Bad place', locality: '' }, captionOutcome: held }));
  });

  it('answers null without a place and keeps old clients working', async () => {
    const repo = repository({ getPost: vi.fn(async () => postRow({ author_id: me.id })) });
    const response = await app({ repo }).inject({ method: 'POST', url: '/v1/social/posts', headers, payload: { upload_ids: [uploadId] } });
    expect(repo.createPost).toHaveBeenCalledWith(expect.objectContaining({ location: null }));
    expect(response.json().post.location).toBeNull();
  });

  it.each([
    [{ name: '' }],
    [{ name: 'x'.repeat(61) }],
    [{ name: 'Ok', locality: 'y'.repeat(61) }],
    [{ name: 'Ok', latitude: 52.5 }],
    ['Berlin'],
  ])('validates places %#', async (location) => {
    const repo = repository();
    const response = await app({ repo }).inject({ method: 'POST', url: '/v1/social/posts', headers, payload: { upload_ids: [uploadId], location } });
    expect(response.statusCode).toBe(400);
    expect(repo.createPost).not.toHaveBeenCalled();
  });

  it('changes, keeps and removes the place and re-checks only on change', async () => {
    const repo = repository({ getPost: vi.fn(async () => postRow({ author_id: me.id, location_name: 'Gold Gym', location_locality: 'Berlin' })) });
    const mod = moderation();
    const server = app({ repo, mod });

    await server.inject({ method: 'PATCH', url: `/v1/social/posts/${postId}`, headers, payload: { location: place } });
    expect(mod.moderateText).not.toHaveBeenCalled();
    expect(repo.updatePost).not.toHaveBeenCalled();

    await server.inject({ method: 'PATCH', url: `/v1/social/posts/${postId}`, headers, payload: { location: { name: 'Park', locality: 'Hamburg' } } });
    expect(mod.moderateText).toHaveBeenLastCalledWith('Leg day\nPark, Hamburg');
    expect(repo.updatePost).toHaveBeenLastCalledWith(postId, me.id, { caption: undefined, commentsEnabled: undefined, location: { name: 'Park', locality: 'Hamburg' } }, approved);

    await server.inject({ method: 'PATCH', url: `/v1/social/posts/${postId}`, headers, payload: { location: null } });
    expect(mod.moderateText).toHaveBeenLastCalledWith('Leg day');
    expect(repo.updatePost).toHaveBeenLastCalledWith(postId, me.id, { caption: undefined, commentsEnabled: undefined, location: null }, approved);

    // A new caption is checked together with the place that stays.
    await server.inject({ method: 'PATCH', url: `/v1/social/posts/${postId}`, headers, payload: { caption: 'Push day' } });
    expect(mod.moderateText).toHaveBeenLastCalledWith('Push day\nGold Gym, Berlin');
  });

  it('shows the place to admins in the queue and in report snapshots', async () => {
    const row = { ...postRow({ status: 'pending_review', location_name: 'Gold Gym', location_locality: '' }), categories: ['word_filter'] };
    const queue = createPostService({
      repository: repository({ listPostQueue: vi.fn(async () => [row]) }),
      followRepository: followRepo(), storage: storage(), moderation: moderation(), signAvatars: async () => new Map(),
      lookupRole: async () => 'admin', tagRepository: tagRepository(),
    });
    const listed = await queue.listQueue(admin, 10, 0);
    expect(listed.posts[0]).toMatchObject({ caption: 'Leg day', location: 'Gold Gym' });

    const service = createPostService({
      repository: repository({ getPost: vi.fn(async () => postRow({ location_name: 'Gold Gym', location_locality: 'Berlin' })) }),
      followRepository: followRepo(), storage: storage(), moderation: moderation(), signAvatars: async () => new Map(),
      lookupRole: async () => 'user', tagRepository: tagRepository(),
    });
    const target = await service.reportTarget(me.id, 'post', postId);
    expect(target?.snapshot).toMatchObject({ location: 'Gold Gym, Berlin' });
  });
});

describe('B10: discover, saved posts and comment preview', () => {
  function savedRepo(overrides: Partial<SavedPostRepository> = {}): SavedPostRepository {
    return {
      listDiscover: vi.fn(async () => [postRow()]),
      getExtras: vi.fn(async () => ({
        saved: new Set([postId]),
        previews: new Map([[postId, [{ post_id: postId, id: commentId, author_id: me.id, author_username: 'alpha', body: 'Stark!', created_at: '2026-12-09 10:05:00+00' }]]]),
      })),
      save: vi.fn(async () => undefined),
      unsave: vi.fn(async () => undefined),
      listSaved: vi.fn(async () => []),
      ...overrides,
    };
  }

  function server(saved: SavedPostRepository | null, repo = repository()) {
    return buildApp({
      authTokenVerifier: verify,
      socialEnabled: true,
      rateLimit: { disabled: true },
      communityNotifier: notifier(),
      postService: createPostService({
        repository: repo, followRepository: followRepo(), storage: storage(), moderation: moderation(),
        signAvatars: async () => new Map(), lookupRole: async () => 'user', tagRepository: tagRepository(), savedPostRepository: saved,
      }),
    });
  }

  it('serves discover with an offset cursor and the extras', async () => {
    const saved = savedRepo();
    const response = await server(saved).inject({ method: 'GET', url: '/v1/social/feed?view=discover&cursor=o10', headers });
    expect(response.statusCode).toBe(200);
    expect(saved.listDiscover).toHaveBeenCalledWith(me.id, 10, 11);
    expect(response.json().posts[0]).toMatchObject({
      saved_by_me: true,
      comment_preview: [{ id: commentId, author: { id: me.id, username: 'alpha' }, body: 'Stark!' }],
    });
    expect(response.json().next_cursor).toBeNull();
  });

  it('rejects bad discover cursors and unknown views', async () => {
    const app = server(savedRepo());
    expect((await app.inject({ method: 'GET', url: '/v1/social/feed?view=discover&cursor=o999999', headers })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/v1/social/feed?view=hot', headers })).statusCode).toBe(400);
  });

  it('keeps the following feed working when the extras fail (migration not run yet)', async () => {
    const repo = repository({ listFeed: vi.fn(async () => [postRow()]) });
    const response = await server(savedRepo({ getExtras: vi.fn(async () => { throw new Error('relation does not exist'); }) }), repo)
      .inject({ method: 'GET', url: '/v1/social/feed', headers });
    expect(response.statusCode).toBe(200);
    expect(response.json().posts[0].saved_by_me).toBeUndefined();
  });

  it('saves visible published posts only and unsaves without checks', async () => {
    const saved = savedRepo();
    const app = server(saved);
    expect((await app.inject({ method: 'PUT', url: `/v1/social/posts/${postId}/save`, headers })).json()).toEqual({ saved: true });
    expect(saved.save).toHaveBeenCalledWith(me.id, postId);
    expect((await app.inject({ method: 'DELETE', url: `/v1/social/posts/${postId}/save`, headers })).json()).toEqual({ saved: false });

    const pending = server(savedRepo(), repository({ getPost: vi.fn(async () => postRow({ author_id: me.id, status: 'pending_review' })) }));
    expect((await pending.inject({ method: 'PUT', url: `/v1/social/posts/${postId}/save`, headers })).statusCode).toBe(404);
  });

  it('lists saved posts and needs a login', async () => {
    const app = server(savedRepo({ listSaved: vi.fn(async () => [{ id: postId, status: 'published' as const, created_at: '2026-12-09 10:00:00+00', saved_at: '2026-12-10 10:00:00+00', media_count: 2, thumb_key: 'social/a_t.jpg', kind: 'image' as const }]) }));
    const response = await app.inject({ method: 'GET', url: '/v1/social/saved', headers });
    expect(response.json()).toEqual({ posts: [expect.objectContaining({ id: postId, media_count: 2 })], next_cursor: null });
    expect((await app.inject({ method: 'GET', url: '/v1/social/saved' })).statusCode).toBe(401);
  });
});
