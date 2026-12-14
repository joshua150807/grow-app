import { requestApiV1 } from '../../../services/apiClient';
import { SocialResponseError } from './socialNormalizers';

/** Profil-Redesign: profile cards (goal, achievements, top 5) and reposted Seeds (feed videos). */

export const RECOMMENDATION_TYPES = [
  { key: 'book', label: 'Buch', icon: 'book-outline' },
  { key: 'youtube', label: 'YouTube', icon: 'logo-youtube' },
  { key: 'podcast', label: 'Podcast', icon: 'mic-outline' },
  { key: 'movie', label: 'Film', icon: 'film-outline' },
  { key: 'course', label: 'Kurs', icon: 'school-outline' },
  { key: 'other', label: 'Sonstiges', icon: 'sparkles-outline' },
];
const TYPE_KEYS = new Set(RECOMMENDATION_TYPES.map((type) => type.key));

export const SHOWCASE_LIMITS = {
  achievements: 10,
  recommendations: 5,
  title: 60,
  recommendationTitle: 80,
  comment: 300,
  link: 500,
};

export const EMPTY_SHOWCASE = { visible: true, goal: null, achievements: [], recommendations: [] };

const text = (value) => (typeof value === 'string' ? value : '');

function entry(raw) {
  if (!raw || typeof raw.id !== 'string' || typeof raw.title !== 'string' || !raw.title.trim()) return null;
  return { id: raw.id, title: raw.title, comment: text(raw.comment) };
}

function safeLink(value) {
  return typeof value === 'string' && value.startsWith('https://') ? value : null;
}

export function normalizeShowcase(payload) {
  const raw = payload?.showcase;
  if (!raw || typeof raw !== 'object') throw new SocialResponseError();
  return {
    visible: raw.visible !== false,
    goal: entry(raw.goal),
    achievements: Array.isArray(raw.achievements) ? raw.achievements.map(entry).filter(Boolean) : [],
    recommendations: Array.isArray(raw.recommendations)
      ? raw.recommendations
        .map((item) => {
          const base = entry(item);
          if (!base) return null;
          return { ...base, type: TYPE_KEYS.has(item.type) ? item.type : 'other', link: safeLink(item.link) };
        })
        .filter(Boolean)
      : [],
  };
}

export function hasShowcaseContent(showcase) {
  return Boolean(showcase?.goal || showcase?.achievements?.length || showcase?.recommendations?.length);
}

export function getShowcase(userId) {
  return requestApiV1(`/v1/social/profiles/${encodeURIComponent(userId)}/showcase`, {}, normalizeShowcase);
}

/** Replaces all three cards. Empty lists / null hide a card. */
export function saveMyShowcase({ goal, achievements, recommendations }) {
  const body = {
    goal: goal ? { title: goal.title, comment: goal.comment ?? '' } : null,
    achievements: (achievements ?? []).map((item) => ({ title: item.title, comment: item.comment ?? '' })),
    recommendations: (recommendations ?? []).map((item) => ({
      type: item.type,
      title: item.title,
      comment: item.comment ?? '',
      link: item.link ? item.link : null,
    })),
  };
  return requestApiV1('/v1/social/me/showcase', { method: 'PUT', body }, normalizeShowcase);
}

// --- Seeds (feed videos) reposted to a profile ---

/** Same shape the video feed uses (features/feed/services/videos.js). */
function feedVideo(raw) {
  if (!raw || typeof raw.id !== 'string' || typeof raw.video_url !== 'string') return null;
  return {
    id: raw.id,
    title: text(raw.title),
    source: raw.video_url,
    thumbnail: typeof raw.thumbnail_url === 'string' ? raw.thumbnail_url : null,
    repostedAt: text(raw.reposted_at),
  };
}

export function normalizeRepostPage(payload) {
  if (!Array.isArray(payload?.videos)) throw new SocialResponseError();
  return {
    videos: payload.videos.map(feedVideo).filter(Boolean),
    nextCursor: typeof payload.next_cursor === 'string' && payload.next_cursor ? payload.next_cursor : null,
  };
}

export function getProfileReposts(userId, cursor = null) {
  return requestApiV1(
    `/v1/social/profiles/${encodeURIComponent(userId)}/reposts`,
    { query: cursor ? { cursor } : undefined },
    normalizeRepostPage,
  );
}

const ignore = () => null;

export function repostVideo(videoId) {
  return requestApiV1(`/v1/social/videos/${encodeURIComponent(videoId)}/repost`, { method: 'PUT' }, ignore);
}

export function unrepostVideo(videoId) {
  return requestApiV1(`/v1/social/videos/${encodeURIComponent(videoId)}/repost`, { method: 'DELETE' }, ignore);
}

export const REPOST_STATUS_BATCH = 50;

/** Which of these videos the viewer reposted (at most 50 per call). */
export function getRepostedVideoIds(videoIds) {
  const ids = [...new Set(videoIds)].slice(0, REPOST_STATUS_BATCH);
  if (ids.length === 0) return Promise.resolve([]);
  return requestApiV1('/v1/social/videos/reposted', { query: { ids: ids.join(',') } }, (payload) => (
    Array.isArray(payload?.video_ids) ? payload.video_ids.filter((value) => typeof value === 'string') : []
  ));
}
