import { requestApiV1 } from '../../../services/apiClient';

/** German labels for the OpenAI moderation categories and our own word filter. */
const CATEGORY_LABELS = {
  sexual: 'Sexuell',
  'sexual/minors': 'Minderjährige (sexuell)',
  harassment: 'Belästigung',
  'harassment/threatening': 'Bedrohung',
  hate: 'Hass',
  'hate/threatening': 'Hass mit Drohung',
  illicit: 'Illegales',
  'illicit/violent': 'Illegales mit Gewalt',
  'self-harm': 'Selbstverletzung',
  'self-harm/intent': 'Selbstverletzung (Absicht)',
  'self-harm/instructions': 'Selbstverletzung (Anleitung)',
  violence: 'Gewalt',
  'violence/graphic': 'Gewalt (drastisch)',
  word_filter: 'Wortfilter',
};

export function moderationCategoryLabel(category) {
  return CATEGORY_LABELS[category] ?? category;
}

function text(value) {
  return typeof value === 'string' && value.trim() ? value : null;
}

function postText(raw) {
  const parts = [text(raw.caption), text(raw.location) ? `Standort: ${raw.location}` : null].filter(Boolean);
  return parts.length ? parts.join('\n') : null;
}

export function normalizeModerationItem(raw) {
  if (!raw || typeof raw.id !== 'string') return null;
  if (raw.moderation_status !== 'blocked' && raw.moderation_status !== 'pending_review') return null;
  const targetType = ['post', 'comment', 'story', 'story_answer'].includes(raw.target_type) ? raw.target_type : 'media_upload';
  const previewUrls = Array.isArray(raw.preview_urls)
    ? raw.preview_urls.filter((url) => typeof url === 'string' && url.length)
    : [];
  // Videos are never approved automatically: the admin plays them from these short-lived links.
  const videoUrls = [
    ...(Array.isArray(raw.video_urls) ? raw.video_urls : []),
    ...(typeof raw.video_url === 'string' ? [raw.video_url] : []),
  ].filter((url) => typeof url === 'string' && url.startsWith('https://'));
  return {
    id: raw.id,
    // media_upload: a single image or video · post / story: text or media held back · comment / story_answer (S17b): text held back.
    targetType,
    // S22e: the place of a post is free text too, so the admin sees it with the caption.
    text: targetType === 'post' ? postText(raw) : targetType === 'comment' || targetType === 'story_answer' ? text(raw.body) : targetType === 'story' ? text(raw.text) : null,
    purpose: raw.purpose === 'story' || raw.purpose === 'chat' ? raw.purpose : 'post',
    kind: raw.kind,
    status: raw.moderation_status,
    owner: {
      id: typeof raw.owner?.id === 'string' ? raw.owner.id : null,
      username: text(raw.owner?.username),
    },
    provider: text(raw.provider),
    categories: Array.isArray(raw.categories) ? raw.categories.filter((item) => typeof item === 'string') : [],
    // Without a check (provider down / no key) the reason is shown instead of categories.
    error: text(raw.error),
    previewUrl: text(raw.preview_url) ?? previewUrls[0] ?? null,
    previewCount: previewUrls.length || (text(raw.preview_url) ? 1 : 0),
    videoUrls,
    createdAt: text(raw.created_at),
    checkedAt: text(raw.checked_at),
  };
}

export function normalizeModerationQueue(payload) {
  if (!Array.isArray(payload?.items)) throw new Error('Invalid moderation queue response.');
  return {
    items: payload.items.map(normalizeModerationItem).filter(Boolean),
    openCount: Number.isFinite(payload.open_count) ? payload.open_count : 0,
  };
}

/** status: 'all' | 'blocked' | 'pending_review' */
export function loadSocialModerationQueue({ status = 'all', page = 0, limit = 50 } = {}) {
  return requestApiV1('/v1/admin/social/moderation', { query: { status, page, limit } }, normalizeModerationQueue);
}

/** action: 'approve' | 'remove'; targetType: 'media_upload' | 'post' | 'comment' | 'story' | 'story_answer' */
export function reviewSocialModerationItem(itemId, { action, note, targetType = 'media_upload' }) {
  return requestApiV1(`/v1/admin/social/moderation/${encodeURIComponent(itemId)}`, {
    method: 'PATCH',
    body: { target_type: targetType, action, ...(note ? { note } : {}) },
  }, (payload) => payload?.item ?? null);
}
