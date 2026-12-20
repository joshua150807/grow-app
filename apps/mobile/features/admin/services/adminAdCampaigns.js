import { requestApiV1 } from '../../../services/apiClient';

// Eigene Sponsor-Seeds (Monetarisierung M7). Nur Admin/CEO; das Backend prüft die Rolle.
// Eine neue Kampagne startet immer als Entwurf. Live geht sie erst, wenn ein Admin sie nach
// Sichtung von Video/Bild, Text und Link aktiviert.

export const CAMPAIGN_STATUSES = ['draft', 'active', 'paused', 'ended'];

const STATUS_LABELS = {
  draft: 'Entwurf',
  active: 'Live',
  paused: 'Pausiert',
  ended: 'Beendet',
};

export function campaignStatusLabel(status) {
  return STATUS_LABELS[status] ?? 'Unbekannt';
}

/** Which status changes the admin can make from a status. */
export function campaignActions(status) {
  switch (status) {
    case 'draft': return [{ status: 'active', label: 'Prüfen & live schalten' }, { status: 'ended', label: 'Verwerfen' }];
    case 'active': return [{ status: 'paused', label: 'Pausieren' }, { status: 'ended', label: 'Beenden' }];
    case 'paused': return [{ status: 'active', label: 'Fortsetzen' }, { status: 'ended', label: 'Beenden' }];
    default: return [];
  }
}

function int(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
}

export function normalizeCampaign(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return null;
  const impressions = int(raw.impressions);
  const clicks = int(raw.clicks);
  return {
    id: raw.id,
    advertiserName: String(raw.advertiserName ?? ''),
    title: String(raw.title ?? ''),
    body: typeof raw.body === 'string' ? raw.body : null,
    ctaLabel: String(raw.ctaLabel ?? ''),
    ctaUrl: String(raw.ctaUrl ?? ''),
    status: CAMPAIGN_STATUSES.includes(raw.status) ? raw.status : 'draft',
    priority: int(raw.priority),
    startsAt: typeof raw.startsAt === 'string' ? raw.startsAt : null,
    endsAt: typeof raw.endsAt === 'string' ? raw.endsAt : null,
    maxImpressions: raw.maxImpressions == null ? null : int(raw.maxImpressions),
    impressions,
    clicks,
    ctr: impressions > 0 ? clicks / impressions : 0,
    media: raw.media && typeof raw.media.url === 'string'
      ? { kind: raw.media.kind === 'video' ? 'video' : 'image', url: raw.media.url, thumbUrl: raw.media.thumbUrl ?? null }
      : null,
  };
}

export function normalizeCampaignList(payload) {
  const items = Array.isArray(payload?.items) ? payload.items : [];
  return items.map(normalizeCampaign).filter(Boolean);
}

/** "TT.MM.JJJJ" → Date at local start (or end) of that day, or null. */
export function parseGermanDate(text, { endOfDay = false } = {}) {
  const match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(String(text ?? '').trim());
  if (!match) return null;
  const [, day, month, year] = match.map(Number);
  const date = endOfDay
    ? new Date(year, month - 1, day, 23, 59, 59, 0)
    : new Date(year, month - 1, day, 0, 0, 0, 0);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

export function formatGermanDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (number) => String(number).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
}

function isHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** Checks the form like the server does and builds the API payload. */
export function buildCampaignPayload(form) {
  const advertiserName = String(form.advertiserName ?? '').trim();
  const title = String(form.title ?? '').trim();
  const body = String(form.body ?? '').trim();
  const ctaLabel = String(form.ctaLabel ?? '').trim();
  const ctaUrl = String(form.ctaUrl ?? '').trim();
  if (!advertiserName || advertiserName.length > 80) return { error: 'Werbepartner fehlt (max. 80 Zeichen).' };
  if (!title || title.length > 120) return { error: 'Titel fehlt (max. 120 Zeichen).' };
  if (body.length > 300) return { error: 'Text ist zu lang (max. 300 Zeichen).' };
  if (!ctaLabel || ctaLabel.length > 30) return { error: 'Button-Text fehlt (max. 30 Zeichen).' };
  if (ctaUrl.length > 500 || !isHttpsUrl(ctaUrl)) return { error: 'Der Link muss mit https:// beginnen.' };
  if (!form.mediaUploadId) return { error: 'Bitte lade zuerst ein Video oder Bild hoch.' };
  const startsAt = parseGermanDate(form.startsAt);
  const endsAt = parseGermanDate(form.endsAt, { endOfDay: true });
  if (!startsAt || !endsAt) return { error: 'Bitte Start und Ende als TT.MM.JJJJ angeben.' };
  if (endsAt <= startsAt) return { error: 'Das Ende muss nach dem Start liegen.' };
  const priorityText = String(form.priority ?? '').trim();
  const priority = priorityText ? Number(priorityText) : 0;
  if (!Number.isInteger(priority) || priority < 0 || priority > 100) return { error: 'Priorität: ganze Zahl von 0 bis 100.' };
  const maxText = String(form.maxImpressions ?? '').trim();
  const maxImpressions = maxText ? Number(maxText) : null;
  if (maxImpressions !== null && (!Number.isInteger(maxImpressions) || maxImpressions < 1)) {
    return { error: 'Max. Einblendungen: leer lassen oder ganze Zahl ab 1.' };
  }
  return {
    payload: {
      advertiserName,
      title,
      body: body || null,
      mediaUploadId: form.mediaUploadId,
      ctaLabel,
      ctaUrl,
      status: 'draft',
      priority,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      maxImpressions,
    },
  };
}

export function loadAdCampaigns({ status } = {}) {
  return requestApiV1('/v1/admin/ad-campaigns', { query: status ? { status } : undefined }, normalizeCampaignList);
}

export function createAdCampaign(payload) {
  return requestApiV1('/v1/admin/ad-campaigns', { method: 'POST', body: payload }, (data) => normalizeCampaign(data?.campaign));
}

export function updateAdCampaign(id, patch) {
  return requestApiV1(`/v1/admin/ad-campaigns/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch }, (data) => normalizeCampaign(data?.campaign));
}

export function loadAdCampaignStats(id) {
  return requestApiV1(`/v1/admin/ad-campaigns/${encodeURIComponent(id)}/stats`, {}, (data) => (
    Array.isArray(data?.days)
      ? data.days.map((day) => ({ day: String(day.day), impressions: int(day.impressions), clicks: int(day.clicks) }))
      : []
  ));
}
