import { requestApiV1 } from '../../../services/apiClient';

/** S17c: music library in the admin dashboard (list, switch tracks on/off). */

export const MUSIC_STATUS_FILTERS = [
  { key: 'all', label: 'Alle' },
  { key: 'active', label: 'Aktiv' },
  { key: 'inactive', label: 'Deaktiviert' },
];

const LICENSE_LABELS = { cc0: 'CC0', cc_by: 'CC BY', licensed: 'Lizenz' };

export function normalizeAdminTrack(raw) {
  if (!raw || typeof raw.id !== 'string') return null;
  return {
    id: raw.id,
    title: typeof raw.title === 'string' ? raw.title : 'Ohne Titel',
    artist: typeof raw.artist === 'string' ? raw.artist : '',
    genre: typeof raw.genre === 'string' ? raw.genre : null,
    durationMs: Number(raw.duration_ms) || 0,
    url: typeof raw.url === 'string' && raw.url.startsWith('https://') ? raw.url : null,
    license: raw.license,
    licenseLabel: LICENSE_LABELS[raw.license] ?? String(raw.license ?? ''),
    sourceName: typeof raw.source_name === 'string' ? raw.source_name : '',
    sourceUrl: typeof raw.source_url === 'string' ? raw.source_url : null,
    attribution: typeof raw.attribution === 'string' ? raw.attribution : null,
    isActive: raw.is_active === true,
    useCount: Number(raw.use_count) || 0,
    createdAt: typeof raw.created_at === 'string' ? raw.created_at : null,
  };
}

export function normalizeAdminTrackPage(payload) {
  return {
    tracks: (Array.isArray(payload?.tracks) ? payload.tracks : []).map(normalizeAdminTrack).filter(Boolean),
    nextOffset: Number.isInteger(payload?.next_offset) ? payload.next_offset : null,
    counts: {
      active: Number(payload?.counts?.active) || 0,
      inactive: Number(payload?.counts?.inactive) || 0,
    },
  };
}

export function loadAdminMusic({ status = 'all', offset = 0 } = {}) {
  return requestApiV1('/v1/admin/music', { query: { status, offset } }, normalizeAdminTrackPage);
}

export function setAdminTrackActive(id, isActive) {
  return requestApiV1(`/v1/admin/music/${encodeURIComponent(id)}`, { method: 'PATCH', body: { is_active: isActive } },
    (payload) => normalizeAdminTrack(payload?.track));
}
