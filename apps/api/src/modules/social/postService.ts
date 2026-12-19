import { requireAdminOrCeoFromProfile } from '../../auth/permissions.js';
import { createProfileRoleLookup, type ProfileRoleLookup } from '../../auth/profileRoleRepository.js';
import type { AuthUser } from '../../auth/types.js';
import { config } from '../../config/index.js';
import { AppError } from '../../errors/appError.js';
import { createAvatarUrlSigner, type AvatarUrlSigner } from '../community/avatarUrls.js';
import type { SharedPostPreview } from '../community/conversationService.js';
import type { CommunityNotifier } from '../community/communityNotifier.js';
import { throwCommunityDbError } from '../community/communityErrors.js';
import { decodeOptionalCursor, encodeCursor } from '../community/cursor.js';
import { getConfiguredMediaStorage, type MediaStorage } from '../media/r2Storage.js';
import { getConfiguredModerationService, type ModerationService } from '../moderation/moderationService.js';
import type { ModerationOutcome } from '../moderation/moderationTypes.js';
import { createMusicService, type MusicService } from '../music/musicService.js';
import { createFollowRepository, type FollowRepository } from './followRepository.js';
import { canViewContent } from './followService.js';
import { deleteUploadFiles } from './mediaUploadService.js';
import { extractMentions } from './mentions.js';
import { canTag, createTagRepository, type TagInput, type TagRepository } from './tagRepository.js';
import {
  createPostRepository,
  type CommentRow,
  type FileKeys,
  type PostRepository,
  type PostRow,
} from './postRepository.js';
import { createSavedPostRepository, type SavedPostRepository } from './savedPostRepository.js';
import {
  COMMENT_PREVIEW_LIMIT,
  createPostSchema,
  discoverCursorSchema,
  feedQuerySchema,
  MAX_POSTS_PER_DAY,
  POST_GRID_PAGE_SIZE,
  MEDIA_URL_STABLE_SECONDS,
  POST_MEDIA_URL_TTL_SECONDS,
  postListQuerySchema,
  postParamsSchema,
  TAG_SEARCH_LIMIT,
  tagSearchQuerySchema,
  updatePostSchema,
  usernameParamsSchema,
  type Post,
  type PostGridPage,
  type PostLocation,
  type TagCandidate,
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
  /** Following feed, or with ?view=discover the B10 "Entdecken" feed. */
  feed(user: AuthUser, query: unknown): Promise<FeedPage>;
  /** B10: bookmark a post the viewer can see (published only). */
  savePost(user: AuthUser, params: unknown): Promise<{ saved: true }>;
  unsavePost(user: AuthUser, params: unknown): Promise<{ saved: false }>;
  /** B10: the viewer's own saved posts as a grid. */
  listSaved(user: AuthUser, query: unknown): Promise<PostGridPage>;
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
  /** S20: people for tags and @mentions, with whether their setting allows it. */
  searchTaggable(user: AuthUser, query: unknown): Promise<TagCandidate[]>;
  /** S20: the viewer removes their own tag from a post. */
  removeMyTag(user: AuthUser, params: unknown): Promise<void>;
  /** S20: "Markiert" tab of a profile. */
  listTaggedPosts(user: AuthUser, params: unknown, query: unknown): Promise<PostGridPage>;
  /** S20: @name in a caption or comment → profile id (blocked people are not found). */
  resolveUsername(user: AuthUser, params: unknown): Promise<{ id: string; username: string }>;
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
  /** S22e: "Name, Ort" or null. */
  location: string | null;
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

/** S20: someone was tagged on or mentioned in a published post or comment. */
export type TagNotification = {
  type: 'tag' | 'mention';
  actorId: string;
  recipientIds: string[];
  postId: string;
  commentId?: string;
};

/** One social push per tagged or mentioned person. */
export function tagPushes(notifier: Pick<CommunityNotifier, 'notifySocialActivity'>): (event: TagNotification) => void {
  return (event) => {
    for (const recipientId of event.recipientIds) {
      void notifier.notifySocialActivity(event.type === 'tag'
        ? { type: 'tag', actorId: event.actorId, recipientId, postId: event.postId }
        : { type: 'mention', actorId: event.actorId, recipientId, postId: event.postId, commentId: event.commentId });
    }
  };
}

export type PostServiceDeps = {
  repository?: PostRepository;
  tagRepository?: TagRepository;
  /** Push for new tags and mentions; only called for published content. */
  notifyTags?: (event: TagNotification) => void;
  followRepository?: FollowRepository;
  storage?: MediaStorage | null;
  moderation?: ModerationService;
  signAvatars?: AvatarUrlSigner;
  lookupRole?: ProfileRoleLookup;
  warn?: (context: Record<string, unknown>, message: string) => void;
  /** B10; defaults to Postgres only when the post repository is the real one too. */
  savedPostRepository?: SavedPostRepository | null;
  /** S17c: music library; defaults to Postgres only when the post repository is the real one too. */
  music?: MusicService | null;
  /** S17c: MUSIC_ENABLED kill switch. */
  musicEnabled?: () => boolean;
};

const POST_NOT_FOUND = () => new AppError(404, 'POST_NOT_FOUND', 'Post not found.');

/** S22e: place of a row, null without one. */
export function rowLocation(row: Pick<PostRow, 'location_name' | 'location_locality'>): PostLocation | null {
  return row.location_name ? { name: row.location_name, locality: row.location_locality ?? '' } : null;
}

export function locationLabel(location: PostLocation | null): string {
  if (!location) return '';
  return location.locality ? `${location.name}, ${location.locality}` : location.name;
}

/** Caption and place are checked together: the place is free text, too. */
export function postModerationText(caption: string, location: PostLocation | null): string {
  return [caption, locationLabel(location)].filter(Boolean).join('\n');
}

function sameLocation(a: PostLocation | null, b: PostLocation | null): boolean {
  if (!a || !b) return a === b;
  return a.name === b.name && (a.locality ?? '') === (b.locality ?? '');
}

async function guard<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throwCommunityDbError(error);
  }
}

export function createPostService(deps: PostServiceDeps = {}): PostService {
  const repository = deps.repository ?? createPostRepository();
  const tags = deps.tagRepository ?? createTagRepository();
  const notifyTags = deps.notifyTags ?? (() => undefined);
  const follows = deps.followRepository ?? createFollowRepository();
  const storageOrNull = deps.storage === undefined ? getConfiguredMediaStorage(config) : deps.storage;
  const moderation = deps.moderation ?? getConfiguredModerationService();
  const signAvatars = deps.signAvatars ?? createAvatarUrlSigner();
  const lookupRole = deps.lookupRole ?? createProfileRoleLookup();
  const warn = deps.warn ?? (() => undefined);
  const music = deps.music === undefined ? (deps.repository ? null : createMusicService({ storage: storageOrNull, warn })) : deps.music;
  const musicEnabled = deps.musicEnabled ?? (() => config.MUSIC_ENABLED);
  const saved = deps.savedPostRepository !== undefined
    ? deps.savedPostRepository
    : (deps.repository ? null : createSavedPostRepository());

  /**
   * B10: saved_by_me and the comment preview. Optional extras: if they fail (e.g. the
   * migration has not run yet) the posts are returned without them.
   */
  async function withExtras(viewerId: string, posts: Post[]): Promise<Post[]> {
    if (!saved || posts.length === 0) return posts;
    try {
      const extras = await saved.getExtras(viewerId, posts.map((post) => post.id), COMMENT_PREVIEW_LIMIT);
      return posts.map((post) => ({
        ...post,
        saved_by_me: extras.saved.has(post.id),
        comment_preview: post.comments_enabled && post.status === 'published'
          ? (extras.previews.get(post.id) ?? []).map((row) => ({
            id: row.id,
            author: { id: row.author_id, username: row.author_username },
            body: row.body,
            created_at: row.created_at,
          }))
          : [],
      }));
    } catch (error) {
      warn({ err: error instanceof Error ? error.message : String(error) }, 'Post extras unavailable');
      return posts;
    }
  }

  const sign = (key: string | null) => (key && storageOrNull
    ? storageOrNull.createReadUrl(key, POST_MEDIA_URL_TTL_SECONDS, { stableSeconds: MEDIA_URL_STABLE_SECONDS })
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
      location: rowLocation(row),
      comments_enabled: row.comments_enabled,
      status: row.status,
      media,
      tags: (row.tags ?? []).map((tag) => ({ user: { id: tag.user_id, username: tag.username }, position: tag.position, x: tag.x, y: tag.y })),
      tagged_me: (row.tags ?? []).some((tag) => tag.user_id === viewerId),
      like_count: row.like_count,
      comment_count: row.comment_count,
      liked_by_me: row.liked_by_me,
      is_own: row.author_id === viewerId,
      created_at: row.created_at,
      edited_at: row.edited_at,
      music: await postMusic(row),
    };
  }

  /** S17c: the clip with a signed link; null without music, with music switched off or without storage. */
  async function postMusic(row: PostRow): Promise<Post['music']> {
    if (!row.music || !musicEnabled()) return null;
    const url = await sign(row.music.audio_key);
    if (!url) return null;
    return {
      track_id: row.music.track_id,
      title: row.music.title,
      artist: row.music.artist,
      attribution: row.music.attribution,
      url,
      start_ms: row.music.start_ms,
      duration_ms: row.music.duration_ms,
    };
  }

  /** Author sees everything but removed posts; others only published posts on profiles they may view. */
  async function canSee(viewerId: string, row: PostRow): Promise<boolean> {
    if (row.status === 'removed') return false;
    if (row.author_id === viewerId) return true;
    if (row.status !== 'published') return false;
    const profile = await follows.getProfile(viewerId, row.author_id);
    if (profile && canViewContent(viewerId, profile)) return true;
    // S20: tagged or mentioned people may open the post (like Instagram), unless blocked.
    if (!profile || profile.blocked_by_me) return false;
    return (row.tags ?? []).some((tag) => tag.user_id === viewerId) || tags.isTaggedOrMentioned(row.id, viewerId);
  }

  /** Keeps only people the author may tag (setting, blocks, not yourself). */
  async function allowedTags(authorId: string, input: TagInput[]): Promise<TagInput[]> {
    if (input.length === 0) return [];
    const candidates = await tags.candidatesById(authorId, input.map((tag) => tag.user_id));
    const allowed = new Set(candidates.filter((row) => canTag(authorId, row)).map((row) => row.id));
    return input.filter((tag) => allowed.has(tag.user_id));
  }

  /** @names in a text that may be mentioned → their ids. */
  async function mentionedIds(authorId: string, text: string): Promise<string[]> {
    const names = extractMentions(text);
    if (names.length === 0) return [];
    const candidates = await tags.candidatesByUsername(authorId, names);
    return candidates.filter((row) => canTag(authorId, row)).map((row) => row.id);
  }

  function announce(event: TagNotification) {
    const recipientIds = event.recipientIds.filter((id) => id !== event.actorId);
    if (recipientIds.length > 0) notifyTags({ ...event, recipientIds });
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
      const location = input.location ? { name: input.location.name, locality: input.location.locality ?? '' } : null;
      // S17c: with music switched off the post is published without it; otherwise the clip is checked.
      const chosenMusic = input.music && music && musicEnabled() ? input.music : null;
      if (chosenMusic) await music!.checkClip(chosenMusic);
      const captionOutcome = await moderateCaption(postModerationText(input.caption, location));
      const result = await repository.createPost({
        authorId: user.id,
        uploadIds: input.upload_ids,
        caption: input.caption,
        commentsEnabled: input.comments_enabled,
        location,
        music: chosenMusic,
        captionOutcome,
      });
      if (!result.ok) {
        throw new AppError(422, 'POST_MEDIA_INVALID', result.reason === 'blocked_media'
          ? 'An image was blocked by the content check.'
          : 'One or more images are not ready or do not belong to you.');
      }
      if (chosenMusic) void music!.recordUse(chosenMusic.track_id);
      const newTags = await tags.replaceTags(result.postId, await allowedTags(user.id, input.tags));
      const newMentions = await tags.replaceCaptionMentions(result.postId, user.id, await mentionedIds(user.id, input.caption));
      if (result.status === 'published') {
        announce({ type: 'tag', actorId: user.id, recipientIds: newTags, postId: result.postId });
        announce({ type: 'mention', actorId: user.id, recipientIds: newMentions.filter((id) => !newTags.includes(id)), postId: result.postId });
      }
      const row = await repository.getPost(user.id, result.postId);
      if (!row) throw POST_NOT_FOUND();
      return toPost(user.id, row);
    },

    async getPost(user, params) {
      const { id } = postParamsSchema.parse(params);
      const [post] = await withExtras(user.id, [await toPost(user.id, await loadVisible(user.id, id))]);
      return post;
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
      const nextLocation = input.location === undefined
        ? rowLocation(existing)
        : input.location && { name: input.location.name, locality: input.location.locality ?? '' };
      const locationChanged = input.location !== undefined && !sameLocation(nextLocation, rowLocation(existing));
      const captionOutcome = captionChanged || locationChanged
        ? await moderateCaption(postModerationText(captionChanged ? input.caption! : existing.caption, nextLocation))
        : null;
      if (input.tags?.some((tag) => tag.position >= existing.media.length)) {
        throw new AppError(400, 'BAD_REQUEST', 'A tag points to a photo that is not part of the post.');
      }
      if (captionChanged || locationChanged || input.comments_enabled !== undefined) {
        const updated = await repository.updatePost(id, user.id, {
          caption: captionChanged ? input.caption : undefined,
          commentsEnabled: input.comments_enabled,
          location: locationChanged ? nextLocation : undefined,
        }, captionOutcome);
        if (!updated) throw POST_NOT_FOUND();
      }
      const newTags = input.tags ? await tags.replaceTags(id, await allowedTags(user.id, input.tags)) : [];
      const newMentions = captionChanged ? await tags.replaceCaptionMentions(id, user.id, await mentionedIds(user.id, input.caption!)) : [];
      const row = await repository.getPost(user.id, id);
      if (row?.status === 'published') {
        announce({ type: 'tag', actorId: user.id, recipientIds: newTags, postId: id });
        announce({ type: 'mention', actorId: user.id, recipientIds: newMentions.filter((userId) => !newTags.includes(userId)), postId: id });
      }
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
      const mentioned = await tags.addCommentMentions(id, row.id, user.id, await mentionedIds(user.id, input.body));
      if (row.status === 'published') announce({ type: 'mention', actorId: user.id, recipientIds: mentioned, postId: id, commentId: row.id });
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
      const { cursor, view } = feedQuerySchema.parse(query ?? {});
      if (view === 'discover') {
        if (!saved) return { posts: [], next_cursor: null };
        const parsed = cursor === undefined ? { success: true as const, data: 0 } : discoverCursorSchema.safeParse(cursor);
        if (!parsed.success) throw new AppError(400, 'INVALID_CURSOR', 'Invalid cursor.');
        const offset = parsed.data;
        const rows = await saved.listDiscover(user.id, offset, FEED_PAGE_SIZE + 1);
        const visible = rows.slice(0, FEED_PAGE_SIZE);
        const avatars = await signAvatars(visible.map((row) => row.author_avatar_path));
        const posts = await Promise.all(visible.map((row) => toPost(user.id, row, avatars)));
        const nextOffset = offset + visible.length;
        return {
          posts: await withExtras(user.id, posts),
          next_cursor: rows.length > FEED_PAGE_SIZE && discoverCursorSchema.safeParse(`o${nextOffset}`).success ? `o${nextOffset}` : null,
        };
      }
      const rows = await repository.listFeed(user.id, decodeOptionalCursor(cursor), FEED_PAGE_SIZE + 1);
      const visible = rows.slice(0, FEED_PAGE_SIZE);
      const avatars = await signAvatars(visible.map((row) => row.author_avatar_path));
      const last = visible[visible.length - 1];
      return {
        posts: await withExtras(user.id, await Promise.all(visible.map((row) => toPost(user.id, row, avatars)))),
        next_cursor: rows.length > FEED_PAGE_SIZE && last ? encodeCursor({ t: last.created_at, id: last.id }) : null,
      };
    },

    async savePost(user, params) {
      const { id } = postParamsSchema.parse(params);
      const row = await loadVisible(user.id, id);
      if (row.status !== 'published' || !saved) throw POST_NOT_FOUND();
      await saved.save(user.id, id);
      return { saved: true };
    },

    async unsavePost(user, params) {
      const { id } = postParamsSchema.parse(params);
      if (saved) await saved.unsave(user.id, id);
      return { saved: false };
    },

    async listSaved(user, query) {
      const { cursor } = postListQuerySchema.parse(query ?? {});
      if (!saved) return { posts: [], next_cursor: null };
      const rows = await saved.listSaved(user.id, decodeOptionalCursor(cursor), POST_GRID_PAGE_SIZE + 1);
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
        next_cursor: rows.length > POST_GRID_PAGE_SIZE && last ? encodeCursor({ t: last.saved_at, id: last.id }) : null,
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
          location: locationLabel(rowLocation(row)) || null,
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
      if (action === 'approve') {
        // Tags and mentions of a post that waited for review are announced once it is visible.
        const recipients = await tags.postRecipients(postId);
        announce({ type: 'tag', actorId: result.author_id, recipientIds: recipients.tagged, postId });
        announce({ type: 'mention', actorId: result.author_id, recipientIds: recipients.mentioned.filter((id) => !recipients.tagged.includes(id)), postId });
      }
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
            location: locationLabel(rowLocation(row)) || null,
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

    async searchTaggable(user, query) {
      const { q } = tagSearchQuerySchema.parse(query ?? {});
      const rows = await tags.search(user.id, q, TAG_SEARCH_LIMIT);
      const avatars = await signAvatars(rows.map((row) => row.avatar_path));
      return rows.map((row) => ({
        id: row.id,
        username: row.username,
        avatar_url: row.avatar_path ? avatars.get(row.avatar_path) ?? null : null,
        can_tag: canTag(user.id, row),
      }));
    },

    async removeMyTag(user, params) {
      const { id } = postParamsSchema.parse(params);
      if (!(await tags.removeTag(id, user.id))) throw new AppError(404, 'TAG_NOT_FOUND', 'You are not tagged on this post.');
    },

    async listTaggedPosts(user, params, query) {
      const { id } = postParamsSchema.parse(params);
      const { cursor } = postListQuerySchema.parse(query ?? {});
      if (id !== user.id) {
        const profile = await follows.getProfile(user.id, id);
        if (!profile) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
        if (!canViewContent(user.id, profile)) throw new AppError(403, 'PROFILE_PRIVATE', 'This profile is private.');
      }
      const rows = await tags.listTaggedPosts(user.id, id, decodeOptionalCursor(cursor), POST_GRID_PAGE_SIZE + 1);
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
        next_cursor: rows.length > POST_GRID_PAGE_SIZE && last ? encodeCursor({ t: last.tagged_at, id: last.id }) : null,
      };
    },

    async resolveUsername(user, params) {
      const { username } = usernameParamsSchema.parse(params);
      const found = await tags.resolveUsername(user.id, username);
      if (!found) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
      return found;
    },

    async removeCommentAsAdmin(commentId) {
      const comment = await repository.getComment(commentId);
      if (!comment) return false;
      await repository.deleteComment(commentId);
      return true;
    },
  };
}
