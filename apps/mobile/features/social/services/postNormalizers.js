import { normalizePlayback } from '../utils/music';
import { SocialResponseError } from './socialNormalizers';

const POST_STATUSES = new Set(['published', 'pending_review']);

function text(value) {
  return typeof value === 'string' && value.trim() ? value : null;
}

function count(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

function dimension(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function normalizeAuthor(raw) {
  if (!raw || typeof raw.id !== 'string') return null;
  return { id: raw.id, username: typeof raw.username === 'string' ? raw.username : '', avatarUrl: text(raw.avatar_url) };
}

export function normalizeMedia(raw) {
  if (!raw || typeof raw.id !== 'string') return null;
  return {
    id: raw.id,
    kind: raw.kind === 'video' ? 'video' : 'image',
    url: text(raw.url),
    // A video URL is no image: videos fall back to their poster frame.
    thumbUrl: raw.kind === 'video' ? text(raw.thumb_url) ?? text(raw.poster_url) : text(raw.thumb_url) ?? text(raw.url),
    posterUrl: text(raw.poster_url),
    width: dimension(raw.width),
    height: dimension(raw.height),
    durationSeconds: dimension(raw.duration_seconds),
  };
}

function unit(value) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : null;
}

/** S20: a tagged person on one photo; x/y are 0..1 of the photo. */
export function normalizePostTag(raw) {
  if (!raw || typeof raw.user?.id !== 'string' || typeof raw.user?.username !== 'string') return null;
  const x = unit(raw.x);
  const y = unit(raw.y);
  if (x === null || y === null) return null;
  return { userId: raw.user.id, username: raw.user.username, position: Number.isInteger(raw.position) && raw.position >= 0 ? raw.position : 0, x, y };
}

/** S22e: place of a post (name + town), null without one. */
export function normalizePostLocation(raw) {
  if (!raw || typeof raw.name !== 'string' || !raw.name.trim()) return null;
  return { name: raw.name.trim(), locality: typeof raw.locality === 'string' ? raw.locality.trim() : '' };
}

export function normalizePostData(raw) {
  if (!raw || typeof raw.id !== 'string') return null;
  const author = normalizeAuthor(raw.author);
  if (!author) return null;
  const media = Array.isArray(raw.media) ? raw.media.map(normalizeMedia).filter(Boolean) : [];
  return {
    id: raw.id,
    author,
    caption: typeof raw.caption === 'string' ? raw.caption : '',
    location: normalizePostLocation(raw.location),
    // S17c: null without music (or with an older API).
    music: normalizePlayback(raw.music),
    commentsEnabled: raw.comments_enabled !== false,
    status: POST_STATUSES.has(raw.status) ? raw.status : 'published',
    media,
    tags: Array.isArray(raw.tags) ? raw.tags.map(normalizePostTag).filter(Boolean) : [],
    taggedMe: raw.tagged_me === true,
    likeCount: count(raw.like_count),
    commentCount: count(raw.comment_count),
    likedByMe: raw.liked_by_me === true,
    isOwn: raw.is_own === true,
    createdAt: text(raw.created_at),
    editedAt: text(raw.edited_at),
    // B10: older backends send no saved_by_me; then the bookmark stays hidden.
    canSave: typeof raw.saved_by_me === 'boolean',
    savedByMe: raw.saved_by_me === true,
    commentPreview: Array.isArray(raw.comment_preview) ? raw.comment_preview.map(normalizeCommentPreview).filter(Boolean).slice(0, 2) : [],
  };
}

/** B10: one comment under a feed post (username + text). */
export function normalizeCommentPreview(raw) {
  if (!raw || typeof raw.id !== 'string' || typeof raw.body !== 'string' || typeof raw.author?.id !== 'string') return null;
  return { id: raw.id, author: { id: raw.author.id, username: typeof raw.author.username === 'string' ? raw.author.username : '' }, body: raw.body };
}

export function normalizeSaveResult(payload) {
  if (typeof payload?.saved !== 'boolean') throw new SocialResponseError();
  return { saved: payload.saved };
}

export function normalizePost(payload) {
  const post = normalizePostData(payload?.post);
  if (!post) throw new SocialResponseError();
  return post;
}

export function normalizeFeedPage(payload) {
  if (!Array.isArray(payload?.posts)) throw new SocialResponseError();
  return {
    posts: payload.posts.map(normalizePostData).filter(Boolean),
    nextCursor: text(payload.next_cursor),
  };
}

export function normalizeGridPage(payload) {
  if (!Array.isArray(payload?.posts)) throw new SocialResponseError();
  return {
    posts: payload.posts
      .filter((raw) => raw && typeof raw.id === 'string')
      .map((raw) => ({
        id: raw.id,
        thumbUrl: text(raw.thumb_url),
        mediaCount: Math.max(1, count(raw.media_count)),
        kind: raw.kind === 'video' ? 'video' : 'image',
        status: POST_STATUSES.has(raw.status) ? raw.status : 'published',
        createdAt: text(raw.created_at),
      })),
    nextCursor: text(payload.next_cursor),
  };
}

export function normalizeCommentData(raw) {
  if (!raw || typeof raw.id !== 'string' || typeof raw.body !== 'string') return null;
  const author = normalizeAuthor(raw.author);
  if (!author) return null;
  return {
    id: raw.id,
    postId: typeof raw.post_id === 'string' ? raw.post_id : null,
    author,
    body: raw.body,
    status: raw.status === 'pending_review' ? 'pending_review' : 'published',
    createdAt: text(raw.created_at),
    canDelete: raw.can_delete === true,
  };
}

export function normalizeComment(payload) {
  const comment = normalizeCommentData(payload?.comment);
  if (!comment) throw new SocialResponseError();
  return comment;
}

export function normalizeCommentPage(payload) {
  if (!Array.isArray(payload?.comments)) throw new SocialResponseError();
  return {
    comments: payload.comments.map(normalizeCommentData).filter(Boolean),
    commentsEnabled: payload.comments_enabled !== false,
    nextCursor: text(payload.next_cursor),
  };
}

export function normalizeLikerPage(payload) {
  if (!Array.isArray(payload?.users)) throw new SocialResponseError();
  return {
    users: payload.users.map(normalizeAuthor).filter(Boolean),
    nextCursor: text(payload.next_cursor),
  };
}

export function normalizeLikeResult(payload) {
  return { liked: payload?.liked === true, likeCount: count(payload?.like_count) };
}

export function normalizeUpload(payload) {
  const raw = payload?.upload;
  if (!raw || typeof raw.id !== 'string') throw new SocialResponseError();
  return {
    id: raw.id,
    status: raw.status,
    moderationStatus: raw.moderation_status,
    kind: raw.kind === 'video' ? 'video' : 'image',
    url: text(raw.url),
    thumbUrl: text(raw.thumb_url),
    durationMs: dimension(raw.duration_ms),
  };
}

export function normalizeUploadGrant(payload) {
  const upload = normalizeUpload(payload);
  if (typeof payload?.upload_url !== 'string' || !/^https:\/\//.test(payload.upload_url)) throw new SocialResponseError();
  return {
    upload,
    uploadUrl: payload.upload_url,
    uploadHeaders: payload.upload_headers && typeof payload.upload_headers === 'object' ? payload.upload_headers : {},
  };
}

/** Parses ISO and Postgres text timestamps ("2026-12-06 10:00:00.12+00"), which Hermes rejects as-is. */
export function parseTimestamp(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const iso = value.trim().replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00');
  const time = Date.parse(iso);
  return Number.isFinite(time) ? new Date(time) : null;
}

/** Relative German time like on other platforms: "gerade eben", "5 Min.", "3 Std.", "2 T.", then a date. */
export function formatRelativeTime(value, now = Date.now()) {
  const date = value instanceof Date ? value : parseTimestamp(value);
  if (!date || Number.isNaN(date.getTime())) return '';
  const seconds = Math.max(0, Math.floor((now - date.getTime()) / 1000));
  if (seconds < 60) return 'gerade eben';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} Min.`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} Std.`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} T.`;
  return date.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', ...(days > 300 ? { year: 'numeric' } : {}) });
}

/** S20: people for tags and @mentions. */
export function normalizeTagCandidates(payload) {
  if (!Array.isArray(payload?.users)) throw new SocialResponseError();
  return payload.users
    .filter((user) => user && typeof user.id === 'string' && typeof user.username === 'string')
    .map((user) => ({ id: user.id, username: user.username, avatarUrl: text(user.avatar_url), canTag: user.can_tag === true }));
}

export function normalizeResolvedUser(payload) {
  const user = payload?.user;
  if (!user || typeof user.id !== 'string' || typeof user.username !== 'string') throw new SocialResponseError();
  return { id: user.id, username: user.username };
}
