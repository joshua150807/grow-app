import { requestApiV1 } from '../../../services/apiClient';

function text(value) {
  return typeof value === 'string' && value.trim() ? value : null;
}

export function normalizeAdminReport(raw) {
  if (!raw || typeof raw.id !== 'string') return null;
  return {
    id: raw.id,
    targetType: raw.target_type,
    targetId: raw.target_id,
    reason: raw.reason,
    note: text(raw.note),
    snapshot: raw.snapshot && typeof raw.snapshot === 'object' ? raw.snapshot : {},
    status: raw.status,
    createdAt: text(raw.created_at),
    reviewedAt: text(raw.reviewed_at),
    resolutionNote: text(raw.resolution_note),
    resolutionAction: text(raw.resolution_action),
    reporter: raw.reporter_id ? { id: raw.reporter_id, username: text(raw.reporter_username) } : null,
    targetUser: raw.target_user_id ? { id: raw.target_user_id, username: text(raw.target_user_username) } : null,
    targetUserOpenReports: Number.isFinite(raw.target_user_open_reports) ? raw.target_user_open_reports : 0,
    targetUserSuspendedUntil: text(raw.target_user_suspended_until),
    previewUrls: Array.isArray(raw.preview_urls) ? raw.preview_urls.filter((url) => typeof url === 'string' && url.startsWith('https://')) : [],
    // B5: reported voice message (signed link, 15 minutes).
    audioUrl: typeof raw.audio_url === 'string' && raw.audio_url.startsWith('https://') ? raw.audio_url : null,
  };
}

export function normalizeAdminReportList(payload) {
  if (!Array.isArray(payload?.reports)) throw new Error('Invalid admin reports response.');
  return {
    reports: payload.reports.map(normalizeAdminReport).filter(Boolean),
    openCount: Number.isFinite(payload.open_count) ? payload.open_count : 0,
    hasMore: payload.pagination?.has_more === true,
  };
}

export function loadAdminReports({ status = 'open', page = 0, limit = 50 } = {}) {
  return requestApiV1('/v1/admin/reports', { query: { status, page, limit } }, normalizeAdminReportList);
}

export function reviewAdminReport(reportId, { status, action, suspendDays, resolutionNote }) {
  return requestApiV1(`/v1/admin/reports/${encodeURIComponent(reportId)}`, {
    method: 'PATCH',
    body: {
      status,
      ...(action ? { action } : {}),
      ...(suspendDays ? { suspend_days: suspendDays } : {}),
      ...(resolutionNote ? { resolution_note: resolutionNote } : {}),
    },
  }, (payload) => normalizeAdminReport(payload?.report));
}
