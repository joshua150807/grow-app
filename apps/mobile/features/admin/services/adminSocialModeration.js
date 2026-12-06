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

export function normalizeModerationItem(raw) {
  if (!raw || typeof raw.id !== 'string') return null;
  if (raw.moderation_status !== 'blocked' && raw.moderation_status !== 'pending_review') return null;
  return {
    id: raw.id,
    purpose: raw.purpose === 'story' ? 'story' : 'post',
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
    previewUrl: text(raw.preview_url),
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

/** action: 'approve' | 'remove' */
export function reviewSocialModerationItem(itemId, { action, note }) {
  return requestApiV1(`/v1/admin/social/moderation/${encodeURIComponent(itemId)}`, {
    method: 'PATCH',
    body: { action, ...(note ? { note } : {}) },
  }, (payload) => payload?.item ?? null);
}
