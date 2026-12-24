import { toApiClip } from '../utils/music';
import { requestApiV1 } from '../../../services/apiClient';
import { normalizeShareResults } from '../../community/services/videoShareApi';
import {
  normalizeComment,
  normalizeCommentPage,
  normalizeFeedPage,
  normalizeGridPage,
  normalizeLikeResult,
  normalizeLikerPage,
  normalizePost,
  normalizeResolvedUser,
  normalizeSaveResult,
  normalizeTagCandidates,
  normalizeUpload,
  normalizeUploadGrant,
} from './postNormalizers';

const ignore = () => null;
const id = (value) => encodeURIComponent(value);
const page = (cursor) => ({ query: cursor ? { cursor } : undefined });

export function createMediaUpload({ purpose = 'post', contentType, byteSize }) {
  return requestApiV1('/v1/social/media/uploads', {
    method: 'POST',
    body: { purpose, content_type: contentType, byte_size: byteSize },
  }, normalizeUploadGrant);
}

export function completeMediaUpload(uploadId, { posterUploadId } = {}) {
  return requestApiV1(`/v1/social/media/uploads/${id(uploadId)}/complete`, {
    method: 'POST',
    ...(posterUploadId ? { body: { poster_upload_id: posterUploadId } } : {}),
  }, normalizeUpload);
}

export function deleteMediaUpload(uploadId) {
  return requestApiV1(`/v1/social/media/uploads/${id(uploadId)}`, { method: 'DELETE' }, ignore);
}

const toTagBody = (tags) => tags.map((tag) => ({ user_id: tag.userId, position: tag.position, x: tag.x, y: tag.y }));

export function createPost({ uploadIds, caption, commentsEnabled, tags = [], location = null, music = null }) {
  return requestApiV1('/v1/social/posts', {
    method: 'POST',
    body: {
      upload_ids: uploadIds,
      caption: caption ?? '',
      comments_enabled: commentsEnabled !== false,
      // Older APIs reject unknown fields, so tags are only sent when there are some.
      ...(tags.length ? { tags: toTagBody(tags) } : {}),
      // S22e: same reason, only sent with a place.
      ...(location ? { location: { name: location.name, locality: location.locality ?? '' } } : {}),
      // S17c: same reason, only sent with music.
      ...(toApiClip(music) ? { music: toApiClip(music) } : {}),
    },
  }, normalizePost);
}

export function getPost(postId) {
  return requestApiV1(`/v1/social/posts/${id(postId)}`, {}, normalizePost);
}

/** location: a place, null to remove it, undefined to keep it (S22e). */
export function updatePost(postId, { caption, commentsEnabled, tags, location }) {
  return requestApiV1(`/v1/social/posts/${id(postId)}`, {
    method: 'PATCH',
    body: {
      ...(caption !== undefined ? { caption } : {}),
      ...(commentsEnabled !== undefined ? { comments_enabled: commentsEnabled } : {}),
      ...(tags !== undefined ? { tags: toTagBody(tags) } : {}),
      ...(location !== undefined ? { location: location ? { name: location.name, locality: location.locality ?? '' } : null } : {}),
    },
  }, normalizePost);
}

// S20: tags and @mentions
export function searchTaggablePeople(query) {
  return requestApiV1('/v1/social/tags/search', { query: { q: query } }, normalizeTagCandidates);
}

export function removeMyTag(postId) {
  return requestApiV1(`/v1/social/posts/${id(postId)}/tags/me`, { method: 'DELETE' }, ignore);
}

export function getTaggedPosts(userId, cursor = null) {
  return requestApiV1(`/v1/social/profiles/${id(userId)}/tagged`, page(cursor), normalizeGridPage);
}

export function resolveUsername(username) {
  return requestApiV1(`/v1/social/users/by-username/${id(username)}`, {}, normalizeResolvedUser);
}

export function deletePost(postId) {
  return requestApiV1(`/v1/social/posts/${id(postId)}`, { method: 'DELETE' }, ignore);
}

export function getProfilePosts(userId, cursor = null) {
  return requestApiV1(`/v1/social/profiles/${id(userId)}/posts`, page(cursor), normalizeGridPage);
}

/** view: 'following' (default, also what older backends serve) or 'discover' (B10). */
export function getFeed(cursor = null, { view = 'following' } = {}) {
  const query = { ...(cursor ? { cursor } : {}), ...(view === 'discover' ? { view } : {}) };
  return requestApiV1('/v1/social/feed', { query: Object.keys(query).length ? query : undefined }, normalizeFeedPage);
}

// B10: bookmarks, only the viewer sees them.
export function savePost(postId) {
  return requestApiV1(`/v1/social/posts/${id(postId)}/save`, { method: 'PUT' }, normalizeSaveResult);
}

export function unsavePost(postId) {
  return requestApiV1(`/v1/social/posts/${id(postId)}/save`, { method: 'DELETE' }, normalizeSaveResult);
}

export function getSavedPosts(cursor = null) {
  return requestApiV1('/v1/social/saved', page(cursor), normalizeGridPage);
}

export function likePost(postId) {
  return requestApiV1(`/v1/social/posts/${id(postId)}/like`, { method: 'PUT' }, normalizeLikeResult);
}

export function unlikePost(postId) {
  return requestApiV1(`/v1/social/posts/${id(postId)}/like`, { method: 'DELETE' }, normalizeLikeResult);
}

export function getPostLikers(postId, cursor = null) {
  return requestApiV1(`/v1/social/posts/${id(postId)}/likes`, page(cursor), normalizeLikerPage);
}

export function getComments(postId, cursor = null) {
  return requestApiV1(`/v1/social/posts/${id(postId)}/comments`, page(cursor), normalizeCommentPage);
}

export function addComment(postId, body) {
  return requestApiV1(`/v1/social/posts/${id(postId)}/comments`, { method: 'POST', body: { body } }, normalizeComment);
}

export function deleteComment(commentId) {
  return requestApiV1(`/v1/social/comments/${id(commentId)}`, { method: 'DELETE' }, ignore);
}

/** Sends a post into chats (S7); same result shape as video shares. */
export function sharePost(postId, { targets, body, clientShareId }) {
  return requestApiV1(`/v1/social/posts/${id(postId)}/share`, {
    method: 'POST',
    body: { client_share_id: clientShareId, targets, ...(body ? { body } : {}) },
  }, normalizeShareResults);
}
