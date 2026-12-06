import { requireAdminOrCeoFromProfile } from '../../auth/permissions.js';
import { createProfileRoleLookup, type ProfileRoleLookup } from '../../auth/profileRoleRepository.js';
import type { AuthUser } from '../../auth/types.js';
import { config } from '../../config/index.js';
import { AppError } from '../../errors/appError.js';
import { createAvatarUrlSigner, type AvatarUrlSigner } from '../community/avatarUrls.js';
import type { SharedPostPreview } from '../community/conversationService.js';
import { throwCommunityDbError } from '../community/communityErrors.js';
import { decodeOptionalCursor, encodeCursor } from '../community/cursor.js';
import { getConfiguredMediaStorage, type MediaStorage } from '../media/r2Storage.js';
import { getConfiguredModerationService, type ModerationService } from '../moderation/moderationService.js';
import type { ModerationOutcome } from '../moderation/moderationTypes.js';
import { createFollowRepository, type FollowRepository } from './followRepository.js';
import { canViewContent } from './followService.js';
import { deleteUploadFiles } from './mediaUploadService.js';
import {
  createPostRepository,
  type CommentRow,
  type FileKeys,
  type PostRepository,
  type PostRow,
} from './postRepository.js';
import {
  createPostSchema,
  MAX_POSTS_PER_DAY,
  POST_GRID_PAGE_SIZE,
  POST_MEDIA_URL_TTL_SECONDS,
  postListQuerySchema,
  postParamsSchema,
  updatePostSchema,
  type Post,
  type PostGridPage,
} from './postSchemas.js';
import {
  COMMENT_PAGE_SIZE,
  commentParamsSchema,
  createCommentSchema,
  FEED_PAGE_SIZE,
  LIKERS_PAGE_SIZE,
  MAX_COMMENTS_PER_MINUTE,
  type Comment,
  type CommentPage,
  type FeedPage,
  type LikerPage,
} from './interactionSchemas.js';

export type PostService = {
  createPost(user: AuthUser, body: unknown): Promise<Post>;
  getPost(user: AuthUser, params: unknown): Promise<Post>;
  listProfilePosts(user: AuthUser, params: unknown, query: unknown): Promise<PostGridPage>;
  countProfilePosts(viewerId: string, authorId: string): Promise<number>;
  updatePost(user: AuthUser, params: unknown, body: unknown): Promise<Post>;
  deletePost(user: AuthUser, params: unknown): Promise<void>;
  likePost(user: AuthUser, params: unknown): Promise<{ liked: boolean; like_count: number; newly_liked: boolean; author_id: string }>;
  unlikePost(user: AuthUser, params: unknown): Promise<{ liked: boolean; like_count: number }>;
  listLikers(user: AuthUser, params: unknown, query: unknown): Promise<LikerPage>;
  listComments(user: AuthUser, params: unknown, query: unknown): Promise<CommentPage>;
  addComment(user: AuthUser, params: unknown, body: unknown): Promise<{ comment: Comment; post_author_id: string }>;
  deleteComment(user: AuthUser, params: unknown): Promise<void>;
  feed(user: AuthUser, query: unknown): Promise<FeedPage>;
  /** For other modules (chat shares, reports): the post if the viewer may see it, else null. */
  findVisiblePost(viewerId: string, postId: string): Promise<Post | null>;
  /** Previews of shared posts in chats (S7); posts the viewer may not see are left out. */
  sharePreviews(viewerId: string, postIds: string[]): Promise<Map<string, SharedPostPreview>>;
  listQueue(user: AuthUser, limit: number, offset: number): Promise<{ posts: PostQueueItem[]; comments: CommentQueueItem[]; counts: { posts: number; comments: number } }>;
  reviewPost(user: AuthUser, postId: string, action: 'approve' | 'remove', note: string | null): Promise<boolean>;
  reviewComment(user: AuthUser, commentId: string, action: 'approve' | 'remove', note: string | null): Promise<boolean>;
  /** Admin removal from a report (any status). */
  removePostAsAdmin(adminId: string, postId: string, note: string | null): Promise<boolean>;
  removeCommentAsAdmin(commentId: string): Promise<boolean>;
  /** What a report on a post or comment stores (S7); null if the reporter may not see it or it is their own. */
  reportTarget(viewerId: string, type: 'post' | 'comment', id: string): Promise<SocialReportTarget | null>;
  /** Current thumbnails of a reported post (or the post of a reported comment) for the admin view. */
  reportPreviewUrls(type: 'post' | 'comment', id: string, snapshot: Record<string, unknown>): Promise<string[]>;
};

export type SocialReportTarget = { target_user_id: string; snapshot: Record<string, unknown> };

export type PostQueueItem = {
  id: string;
  target_type: 'post';
  moderation_status: 'pending_review';
  owner: { id: string; username: string | null };
  caption: string;
  categories: string[];
  preview_urls: string[];
  video_urls: string[];
  created_at: string;
};

export type CommentQueueItem = {
  id: string;
  target_type: 'comment';
  moderation_status: 'pending_review';
  owner: { id: string; username: string | null };
  body: string;
  post_id: string;
  categories: string[];
  created_at: string;
};

export type PostServiceDeps = {
  repository?: PostRepository;
  followRepository?: FollowRepository;
  storage?: MediaStorage | null;
  moderation?: ModerationService;
  signAvatars?: AvatarUrlSigner;
  lookupRole?: ProfileRoleLookup;
  warn?: (context: Record<string, unknown>, message: string) => void;
};

const POST_NOT_FOUND = () => new AppError(404, 'POST_NOT_FOUND', 'Post not found.');

async function guard<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throwCommunityDbError(error);
  }
}

export function createPostService(deps: PostServiceDeps = {}): PostService {
  const repository = deps.repository ?? createPostRepository();
  const follows = deps.followRepository ?? createFollowRepository();
  const storageOrNull = deps.storage === undefined ? getConfiguredMediaStorage(config) : deps.storage;
  const moderation = deps.moderation ?? getConfiguredModerationService();
  const signAvatars = deps.signAvatars ?? createAvatarUrlSigner();
  const lookupRole = deps.lookupRole ?? createProfileRoleLookup();
  const warn = deps.warn ?? (() => undefined);

  const sign = (key: string | null) => (key && storageOrNull
    ? storageOrNull.createReadUrl(key, POST_MEDIA_URL_TTL_SECONDS)
    : Promise.resolve(null));

  async function toPost(viewerId: string, row: PostRow, avatars?: Map<string, string>): Promise<Post> {
    const avatarMap = avatars ?? await signAvatars([row.author_avatar_path]);
    const media = await Promise.all(row.media.map(async (item) => {
      if (item.kind === 'video') {
        const [url, thumbUrl, posterUrl] = await Promise.all([sign(item.display_key ?? item.object_key), sign(item.thumb_key), sign(item.poster_key)]);
        return {
          id: item.upload_id, kind: 'video' as const, url, thumb_url: thumbUrl, poster_url: posterUrl,
          duration_seconds: item.duration_ms ? Math.round(item.duration_ms / 100) / 10 : null, width: item.width, height: item.height,
        };
      }
      const [url, thumbUrl] = await Promise.all([sign(item.display_key ?? item.object_key), sign(item.thumb_key ?? item.display_key)]);
      return { id: item.upload_id, kind: 'image' as const, url, thumb_url: thumbUrl, width: item.width, height: item.height };
    }));
    return {
      id: row.id,
      author: {
        id: row.author_id,
        username: row.author_username,
        avatar_url: row.author_avatar_path ? avatarMap.get(row.author_avatar_path) ?? null : null,
      },
      caption: row.caption,
      comments_enabled: row.comments_enabled,
      status: row.status,
      media,
      like_count: row.like_count,
      comment_count: row.comment_count,
      liked_by_me: row.liked_by_me,
      is_own: row.author_id === viewerId,
      created_at: row.created_at,
      edited_at: row.edited_at,
    };
  }

  /** Author sees everything but removed posts; others only published posts on profiles they may view. */
  async function canSee(viewerId: string, row: PostRow): Promise<boolean> {
    if (row.status === 'removed') return false;
    if (row.author_id === viewerId) return true;
    if (row.status !== 'published') return false;
    const profile = await follows.getProfile(viewerId, row.author_id);
    return Boolean(profile && canViewContent(viewerId, profile));
  }

  async function loadVisible(viewerId: string, postId: string): Promise<PostRow> {
    const row = await repository.getPost(viewerId, postId);
    if (!row || !(await canSee(viewerId, row))) throw POST_NOT_FOUND();
    return row;
  }

  async function moderateCaption(caption: string): Promise<ModerationOutcome | null> {
    if (!caption) return null;
    try {
      return await moderation.moderateText(caption);
    } catch {
      return { decision: 'pending_review', provider: 'unavailable', flagged: false, categories: [], scores: null, error: 'Moderation could not run', attempts: 0 };
    }
  }

  async function removeFiles(files: FileKeys[]) {
    if (!storageOrNull || files.length === 0) return;
    try {
      await Promise.all(files.map((file) => deleteUploadFiles(storageOrNull, file)));
    } catch {
      warn({ event: 'social_post_files_delete_failed', count: files.length }, 'Post files could not be deleted');
    }
  }

  async function toComment(viewerId: string, row: CommentRow, postAuthorId: string, avatars: Map<string, string>): Promise<Comment> {
    return {
      id: row.id,
      post_id: row.post_id,
      author: {
        id: row.author_id,
        username: row.author_username,
        avatar_url: row.author_avatar_path ? avatars.get(row.author_avatar_path) ?? null : null,
      },
      body: row.body,
      status: row.status === 'pending_review' ? 'pending_review' : 'published',
      created_at: row.created_at,
      can_delete: row.author_id === viewerId || postAuthorId === viewerId,
    };
  }

  async function requireAdmin(user: AuthUser) {
    await requireAdminOrCeoFromProfile(user, lookupRole);
  }

  return {
    async createPost(user, body) {
      const input = createPostSchema.parse(body);
      await guard(() => repository.assertCanAct(user.id));
      if (await repository.countRecentPosts(user.id) >= MAX_POSTS_PER_DAY) {
        throw new AppError(429, 'RATE_LIMITED', 'Daily post limit reached. Please try again tomorrow.');
      }
      const captionOutcome = await moderateCaption(input.caption);
      const result = await repository.createPost({
        authorId: user.id,
        uploadIds: input.upload_ids,
        caption: input.caption,
        commentsEnabled: input.comments_enabled,
        captionOutcome,
      });
      if (!result.ok) {
        throw new AppError(422, 'POST_MEDIA_INVALID', result.reason === 'blocked_media'
          ? 'An image was blocked by the content check.'
          : 'One or more images are not ready or do not belong to you.');
      }
      const row = await repository.getPost(user.id, result.postId);
      if (!row) throw POST_NOT_FOUND();
      return toPost(user.id, row);
    },

    async getPost(user, params) {
      const { id } = postParamsSchema.parse(params);
      return toPost(user.id, await loadVisible(user.id, id));
    },

    async listProfilePosts(user, params, query) {
      const { id } = postParamsSchema.parse(params);
      const { cursor } = postListQuerySchema.parse(query ?? {});
      const isSelf = id === user.id;
      if (!isSelf) {
        const profile = await follows.getProfile(user.id, id);
        if (!profile) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
        if (!canViewContent(user.id, profile)) throw new AppError(403, 'PROFILE_PRIVATE', 'This profile is private.');
      }
      const rows = await repository.listAuthorPosts(id, isSelf, decodeOptionalCursor(cursor), POST_GRID_PAGE_SIZE + 1);
      const visible = rows.slice(0, POST_GRID_PAGE_SIZE);
      const last = visible[visible.length - 1];
      return {
        posts: await Promise.all(visible.map(async (row) => ({
          id: row.id,
          thumb_url: await sign(row.thumb_key),
          kind: row.kind,
          media_count: row.media_count,
          status: row.status,
          created_at: row.created_at,
        }))),
        next_cursor: rows.length > POST_GRID_PAGE_SIZE && last ? encodeCursor({ t: last.created_at, id: last.id }) : null,
      };
    },

    countProfilePosts: (viewerId, authorId) => repository.countAuthorPosts(authorId, viewerId === authorId),

    async updatePost(user, params, body) {
      const { id } = postParamsSchema.parse(params);
      const input = updatePostSchema.parse(body);
      const existing = await repository.getPost(user.id, id);
      if (!existing || existing.author_id !== user.id || existing.status === 'removed') throw POST_NOT_FOUND();
      const captionChanged = input.caption !== undefined && input.caption !== existing.caption;
      const captionOutcome = captionChanged ? await moderateCaption(input.caption!) : null;
      const updated = await repository.updatePost(id, user.id, {
        caption: captionChanged ? input.caption : undefined,
        commentsEnabled: input.comments_enabled,
      }, captionOutcome);
      if (!updated) throw POST_NOT_FOUND();
      const row = await repository.getPost(user.id, id);
      if (!row) throw POST_NOT_FOUND();
      return toPost(user.id, row);
    },

    async deletePost(user, params) {
      const { id } = postParamsSchema.parse(params);
      const files = await repository.deletePost(id, user.id);
      if (!files) throw POST_NOT_FOUND();
      await removeFiles(files);
    },

    async likePost(user, params) {
      const { id } = postParamsSchema.parse(params);
      const row = await loadVisible(user.id, id);
      if (row.status !== 'published') throw POST_NOT_FOUND();
      await guard(() => repository.assertCanAct(user.id));
      const newlyLiked = await repository.like(id, user.id);
      return {
        liked: true,
        like_count: row.like_count + (newlyLiked && !row.liked_by_me ? 1 : 0),
        newly_liked: newlyLiked,
        author_id: row.author_id,
      };
    },

    async unlikePost(user, params) {
      const { id } = postParamsSchema.parse(params);
      const row = await repository.getPost(user.id, id);
      if (!row) throw POST_NOT_FOUND();
      await repository.unlike(id, user.id);
      return { liked: false, like_count: Math.max(0, row.like_count - (row.liked_by_me ? 1 : 0)) };
    },

    async listLikers(user, params, query) {
      const { id } = postParamsSchema.parse(params);
      const { cursor } = postListQuerySchema.parse(query ?? {});
      await loadVisible(user.id, id);
      const rows = await repository.listLikers(user.id, id, decodeOptionalCursor(cursor), LIKERS_PAGE_SIZE + 1);
      const visible = rows.slice(0, LIKERS_PAGE_SIZE);
      const avatars = await signAvatars(visible.map((row) => row.avatar_path));
      const last = visible[visible.length - 1];
      return {
        users: visible.map((row) => ({
          id: row.id,
          username: row.username,
          avatar_url: row.avatar_path ? avatars.get(row.avatar_path) ?? null : null,
        })),
        next_cursor: rows.length > LIKERS_PAGE_SIZE && last ? encodeCursor({ t: last.liked_at, id: last.id }) : null,
      };
    },

    async listComments(user, params, query) {
      const { id } = postParamsSchema.parse(params);
      const { cursor } = postListQuerySchema.parse(query ?? {});
      const post = await loadVisible(user.id, id);
      const rows = await repository.listComments(user.id, id, decodeOptionalCursor(cursor), COMMENT_PAGE_SIZE + 1);
      const visible = rows.slice(0, COMMENT_PAGE_SIZE);
      const avatars = await signAvatars(visible.map((row) => row.author_avatar_path));
      const last = visible[visible.length - 1];
      return {
        comments: await Promise.all(visible.map((row) => toComment(user.id, row, post.author_id, avatars))),
        comments_enabled: post.comments_enabled,
        next_cursor: rows.length > COMMENT_PAGE_SIZE && last ? encodeCursor({ t: last.created_at, id: last.id }) : null,
      };
    },

    async addComment(user, params, body) {
      const { id } = postParamsSchema.parse(params);
      const input = createCommentSchema.parse(body);
      const post = await loadVisible(user.id, id);
      if (post.status !== 'published') throw POST_NOT_FOUND();
      if (!post.comments_enabled) throw new AppError(403, 'FORBIDDEN', 'Comments are turned off for this post.');
      await guard(() => repository.assertCanAct(user.id));
      if (await repository.countRecentComments(user.id, 1) >= MAX_COMMENTS_PER_MINUTE) {
        throw new AppError(429, 'RATE_LIMITED', 'Too many comments. Please wait a moment.');
      }
      let outcome: ModerationOutcome;
      try {
        outcome = await moderation.moderateText(input.body);
      } catch {
        outcome = { decision: 'pending_review', provider: 'unavailable', flagged: false, categories: [], scores: null, error: 'Moderation could not run', attempts: 0 };
      }
      const row = await repository.addComment(id, user.id, input.body, outcome);
      const avatars = await signAvatars([row.author_avatar_path]);
      return { comment: await toComment(user.id, row, post.author_id, avatars), post_author_id: post.author_id };
    },

    async deleteComment(user, params) {
      const { id } = commentParamsSchema.parse(params);
      const comment = await repository.getComment(id);
      // Comment author or post author may delete.
      if (!comment || (comment.author_id !== user.id && comment.post_author_id !== user.id)) {
        throw new AppError(404, 'NOT_FOUND', 'Comment not found.');
      }
      await repository.deleteComment(id);
    },

    async feed(user, query) {
      const { cursor } = postListQuerySchema.parse(query ?? {});
      const rows = await repository.listFeed(user.id, decodeOptionalCursor(cursor), FEED_PAGE_SIZE + 1);
      const visible = rows.slice(0, FEED_PAGE_SIZE);
      const avatars = await signAvatars(visible.map((row) => row.author_avatar_path));
      const last = visible[visible.length - 1];
      return {
        posts: await Promise.all(visible.map((row) => toPost(user.id, row, avatars))),
        next_cursor: rows.length > FEED_PAGE_SIZE && last ? encodeCursor({ t: last.created_at, id: last.id }) : null,
      };
    },

    async findVisiblePost(viewerId, postId) {
      const row = await repository.getPost(viewerId, postId);
      if (!row || row.status !== 'published' || !(await canSee(viewerId, row))) return null;
      return toPost(viewerId, row);
    },

    async sharePreviews(viewerId, postIds) {
      const previews = new Map<string, SharedPostPreview>();
      // Chat pages hold at most 50 messages and shares are rare; one lookup per distinct post is fine.
      await Promise.all([...new Set(postIds)].slice(0, 50).map(async (postId) => {
        const row = await repository.getPost(viewerId, postId);
        if (!row || row.status !== 'published' || !(await canSee(viewerId, row))) return;
        const post = await toPost(viewerId, row);
        previews.set(postId, {
          id: post.id,
          author: post.author,
          caption: post.caption.slice(0, 140),
          thumb_url: post.media[0]?.kind === 'video'
            ? post.media[0].thumb_url ?? post.media[0].poster_url ?? null
            : post.media[0]?.thumb_url ?? post.media[0]?.url ?? null,
          media_count: post.media.length,
        });
      }));
      return previews;
    },

    async listQueue(user, limit, offset) {
      await requireAdmin(user);
      const [posts, comments, counts] = await Promise.all([
        repository.listPostQueue(limit, offset),
        repository.listCommentQueue(limit, offset),
        repository.countQueues(),
      ]);
      return {
        posts: await Promise.all(posts.map(async (row) => ({
          id: row.id,
          target_type: 'post' as const,
          moderation_status: 'pending_review' as const,
          owner: { id: row.author_id, username: row.author_username },
          caption: row.caption,
          categories: row.categories ?? [],
          preview_urls: (await Promise.all(row.media.map((item) => sign(item.kind === 'video' ? item.poster_key : item.display_key ?? item.object_key))))
            .filter((url): url is string => Boolean(url)),
          // Videos always need a person: the admin plays them from these URLs.
          video_urls: (await Promise.all(row.media.filter((item) => item.kind === 'video').map((item) => sign(item.display_key ?? item.object_key))))
            .filter((url): url is string => Boolean(url)),
          created_at: row.created_at,
        }))),
        comments: comments.map((row) => ({
          id: row.id,
          target_type: 'comment' as const,
          moderation_status: 'pending_review' as const,
          owner: { id: row.author_id, username: row.author_username },
          body: row.body,
          post_id: row.post_id,
          categories: row.categories ?? [],
          created_at: row.created_at,
        })),
        counts,
      };
    },

    async reviewPost(user, postId, action, note) {
      await requireAdmin(user);
      const result = await repository.applyPostDecision(postId, user.id, action, note);
      if (!result) return false;
      await removeFiles(result.files);
      return true;
    },

    async reviewComment(user, commentId, action, note) {
      await requireAdmin(user);
      return repository.applyCommentDecision(commentId, user.id, action, note);
    },

    async removePostAsAdmin(adminId, postId, note) {
      const files = await repository.removeReportedPost(postId, adminId, note);
      if (!files) return false;
      await removeFiles(files);
      return true;
    },

    async reportTarget(viewerId, type, id) {
      if (type === 'post') {
        const row = await repository.getPost(viewerId, id);
        if (!row || row.author_id === viewerId || row.status !== 'published' || !(await canSee(viewerId, row))) return null;
        return {
          target_user_id: row.author_id,
          snapshot: {
            post_id: row.id,
            caption: row.caption,
            author_username: row.author_username,
            media_count: row.media.length,
            post_created_at: row.created_at,
          },
        };
      }
      const comment = await repository.getComment(id);
      if (!comment || comment.author_id === viewerId || comment.status !== 'published') return null;
      const post = await repository.getPost(viewerId, comment.post_id);
      if (!post || post.status !== 'published' || !(await canSee(viewerId, post))) return null;
      return {
        target_user_id: comment.author_id,
        snapshot: {
          post_id: comment.post_id,
          body: comment.body,
          author_username: comment.author_username,
          comment_created_at: comment.created_at,
        },
      };
    },

    async reportPreviewUrls(type, id, snapshot) {
      const postId = type === 'post' ? id : typeof snapshot.post_id === 'string' ? snapshot.post_id : null;
      if (!postId) return [];
      const row = await repository.getPost(postId, postId);
      if (!row) return [];
      const urls = await Promise.all(row.media.map((item) => sign(item.kind === 'video' ? item.thumb_key ?? item.poster_key : item.thumb_key ?? item.display_key)));
      return urls.filter((url): url is string => Boolean(url));
    },

    async removeCommentAsAdmin(commentId) {
      const comment = await repository.getComment(commentId);
      if (!comment) return false;
      await repository.deleteComment(commentId);
      return true;
    },
  };
}
