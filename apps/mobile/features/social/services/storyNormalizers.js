import { SocialResponseError } from './socialNormalizers';

const STATUSES = new Set(['published', 'pending_review']);

function text(value) {
  return typeof value === 'string' && value.trim() ? value : null;
}

function positive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function count(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

function unit(value, fallback = 0.5) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : fallback;
}

export function normalizeAuthor(raw) {
  if (!raw || typeof raw.id !== 'string') return null;
  return { id: raw.id, username: typeof raw.username === 'string' ? raw.username : '', avatarUrl: text(raw.avatar_url) };
}

/** Overlays come back as the API stored them; unknown layer types are dropped. */
export function normalizeOverlay(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const base = {
    x: unit(raw.x),
    y: unit(raw.y),
    scale: positive(raw.scale) ?? 1,
    rotation: Number.isFinite(Number(raw.rotation)) ? Number(raw.rotation) : 0,
  };
  if (raw.type === 'text' && text(raw.text)) {
    return {
      ...base,
      type: 'text',
      text: raw.text,
      color: /^#[0-9a-fA-F]{6}$/.test(raw.color ?? '') ? raw.color : '#FFFFFF',
      background: ['none', 'solid', 'soft'].includes(raw.background) ? raw.background : 'none',
      font: ['classic', 'bold', 'serif', 'mono'].includes(raw.font) ? raw.font : 'classic',
    };
  }
  if (raw.type === 'emoji' && text(raw.emoji)) return { ...base, type: 'emoji', emoji: raw.emoji };
  return null;
}

export function normalizeStoryData(raw) {
  if (!raw || typeof raw.id !== 'string') return null;
  const author = normalizeAuthor(raw.author);
  if (!author) return null;
  const media = raw.media ?? {};
  const kind = media.kind === 'video' ? 'video' : 'image';
  return {
    id: raw.id,
    author,
    media: {
      kind,
      url: text(media.url),
      thumbUrl: kind === 'video' ? text(media.thumb_url) ?? text(media.poster_url) : text(media.thumb_url) ?? text(media.url),
      posterUrl: text(media.poster_url),
      durationSeconds: positive(media.duration_seconds),
      width: positive(media.width),
      height: positive(media.height),
    },
    overlays: Array.isArray(raw.overlays) ? raw.overlays.map(normalizeOverlay).filter(Boolean) : [],
    status: STATUSES.has(raw.status) ? raw.status : 'published',
    createdAt: text(raw.created_at),
    expiresAt: text(raw.expires_at),
    isActive: raw.is_active !== false,
    isOwn: raw.is_own === true,
    seenByMe: raw.seen_by_me === true,
    viewCount: raw.view_count === null || raw.view_count === undefined ? null : count(raw.view_count),
    // S18a: likes are private; only the author gets a number.
    likedByMe: raw.liked_by_me === true,
    // S18b: the server decides (the author's "Story-Antworten von" setting). Missing on older APIs → null.
    canReply: typeof raw.can_reply === 'boolean' ? raw.can_reply : null,
    // S17d: older APIs do not send it.
    audience: raw.audience === 'close_friends' ? 'close_friends' : 'everyone',
    likeCount: raw.like_count === null || raw.like_count === undefined ? null : count(raw.like_count),
  };
}

export function normalizeStory(payload) {
  const story = normalizeStoryData(payload?.story);
  if (!story) throw new SocialResponseError();
  return story;
}

export function normalizeStoryList(payload) {
  if (!Array.isArray(payload?.stories)) throw new SocialResponseError();
  return { stories: payload.stories.map(normalizeStoryData).filter(Boolean), nextCursor: text(payload.next_cursor) };
}

export function normalizeTray(payload) {
  if (!Array.isArray(payload?.items)) throw new SocialResponseError();
  return payload.items
    .map((raw) => {
      const author = normalizeAuthor(raw?.author);
      if (!author) return null;
      return {
        author,
        isOwn: raw.is_own === true,
        hasUnseen: raw.has_unseen === true,
        closeFriends: raw.close_friends === true,
        storyCount: count(raw.story_count),
        latestAt: text(raw.latest_at),
      };
    })
    .filter(Boolean);
}

export function normalizeViewerPage(payload) {
  if (!Array.isArray(payload?.viewers)) throw new SocialResponseError();
  return {
    viewers: payload.viewers.map((raw) => {
      const author = normalizeAuthor(raw);
      return author ? { ...author, viewedAt: text(raw.viewed_at), liked: raw.liked === true } : null;
    }).filter(Boolean),
    viewCount: count(payload.view_count),
    likeCount: count(payload.like_count),
    nextCursor: text(payload.next_cursor),
  };
}

export function normalizeHighlightData(raw) {
  if (!raw || typeof raw.id !== 'string') return null;
  return {
    id: raw.id,
    title: typeof raw.title === 'string' ? raw.title : '',
    coverUrl: text(raw.cover_url),
    storyCount: count(raw.story_count),
    createdAt: text(raw.created_at),
  };
}

export function normalizeHighlight(payload) {
  const highlight = normalizeHighlightData(payload?.highlight);
  if (!highlight) throw new SocialResponseError();
  return highlight;
}

export function normalizeHighlightList(payload) {
  if (!Array.isArray(payload?.highlights)) throw new SocialResponseError();
  return payload.highlights.map(normalizeHighlightData).filter(Boolean);
}

export function normalizeHighlightDetail(payload) {
  const highlight = normalizeHighlightData(payload?.highlight);
  if (!highlight || !Array.isArray(payload?.stories)) throw new SocialResponseError();
  return { highlight, stories: payload.stories.map(normalizeStoryData).filter(Boolean) };
}

/** S17d: the own close friends list. */
export function normalizeCloseFriends(payload) {
  if (!Array.isArray(payload?.users)) throw new SocialResponseError();
  return {
    users: payload.users
      .filter((user) => user && typeof user.id === 'string' && typeof user.username === 'string')
      .map((user) => ({ id: user.id, username: user.username, avatarUrl: text(user.avatar_url) })),
    max: Number.isInteger(payload.max) && payload.max > 0 ? payload.max : 500,
  };
}
