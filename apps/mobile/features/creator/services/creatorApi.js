import { requestApiV1 } from '../../../services/apiClient';

// Creator-System V1 (docs/creator/creator-system-plan.md). Everything goes through /v1; the API
// switch CREATOR_ENABLED answers 404 NOT_FOUND while creators are switched off.

const id = (value) => encodeURIComponent(value);
const ignore = () => null;
const text = (value) => (typeof value === 'string' ? value : null);
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : null);

export const CREATOR_STATUS = Object.freeze({
  NONE: 'none',
  PENDING: 'pending',
  REJECTED: 'rejected',
  APPROVED: 'approved',
  SUSPENDED: 'suspended',
});

export function normalizeApplication(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    id: String(raw.id),
    userId: text(raw.user_id),
    username: text(raw.username),
    motivation: text(raw.motivation) ?? '',
    experience: text(raw.experience),
    contentFocus: text(raw.content_focus),
    socialLinks: Array.isArray(raw.social_links) ? raw.social_links.filter((link) => typeof link === 'string') : [],
    status: text(raw.status) ?? 'pending',
    rejectionReason: text(raw.rejection_reason),
    reviewedAt: text(raw.reviewed_at),
    createdAt: text(raw.created_at),
  };
}

export function normalizeCreatorMe(raw) {
  const limits = raw?.limits ?? {};
  const status = Object.values(CREATOR_STATUS).includes(raw?.status) ? raw.status : CREATOR_STATUS.NONE;
  return {
    status,
    application: normalizeApplication(raw?.application),
    canReapplyAt: text(raw?.can_reapply_at),
    termsVersion: text(raw?.terms_version) ?? '',
    limits: {
      maxVideoSeconds: num(limits.max_video_seconds) ?? 90,
      maxVideoBytes: num(limits.max_video_bytes) ?? 150 * 1024 * 1024,
      videosPerDay: num(limits.videos_per_day) ?? 3,
      videosLeftToday: num(limits.videos_left_today),
    },
  };
}

export function normalizeOwnVideo(raw) {
  return {
    id: String(raw?.id),
    title: text(raw?.title) ?? '',
    description: text(raw?.description),
    status: text(raw?.status) ?? 'pending',
    rejectionReason: text(raw?.rejection_reason),
    durationMs: num(raw?.duration_ms),
    thumbUrl: text(raw?.thumb_url),
    feedVideoId: text(raw?.feed_video_id),
    createdAt: text(raw?.created_at),
    reviewedAt: text(raw?.reviewed_at),
  };
}

export function normalizeQueueItem(raw) {
  return {
    id: String(raw?.id),
    status: text(raw?.status) ?? 'pending',
    title: text(raw?.title) ?? '',
    description: text(raw?.description),
    creator: {
      id: text(raw?.creator?.id),
      username: text(raw?.creator?.username),
      status: text(raw?.creator?.status),
      approvedVideos: num(raw?.creator?.approved_videos) ?? 0,
    },
    durationMs: num(raw?.duration_ms),
    width: num(raw?.width),
    height: num(raw?.height),
    byteSize: num(raw?.byte_size),
    posterBlocked: raw?.poster_check === 'blocked',
    reviewNote: text(raw?.review_note),
    posterUrl: text(raw?.poster_url),
    videoUrl: text(raw?.video_url),
    createdAt: text(raw?.created_at),
  };
}

/** Same shape as the feed (getActiveVideos) so VideoFeed can play them. */
export function normalizePublicVideo(raw) {
  return {
    id: String(raw?.video_id),
    creatorVideoId: text(raw?.id),
    title: text(raw?.title) ?? '',
    source: text(raw?.video_url),
    thumbnail: text(raw?.thumbnail_url),
    durationMs: num(raw?.duration_ms),
    saved: false,
  };
}

// --- Creator ----------------------------------------------------------------------------------

export function getCreatorMe() {
  return requestApiV1('/v1/creator/me', {}, normalizeCreatorMe);
}

export function submitCreatorApplication({ motivation, experience, contentFocus, socialLinks, termsVersion }) {
  const body = {
    motivation: motivation.trim(),
    confirmed_adult: true,
    terms_version: termsVersion,
  };
  if (experience?.trim()) body.experience = experience.trim();
  if (contentFocus?.trim()) body.content_focus = contentFocus.trim();
  const links = (socialLinks ?? []).map((link) => link.trim()).filter(Boolean);
  if (links.length) body.social_links = links;
  return requestApiV1('/v1/creator/applications', { method: 'POST', body }, (payload) => normalizeApplication(payload?.application));
}

export function submitCreatorVideo({ uploadId, title, description }) {
  const body = { upload_id: uploadId, title: title.trim() };
  if (description?.trim()) body.description = description.trim();
  return requestApiV1('/v1/creator/videos', { method: 'POST', body }, (payload) => normalizeOwnVideo(payload?.video));
}

export function getMyCreatorVideos(before = null) {
  return requestApiV1('/v1/creator/videos', { query: before ? { before } : undefined }, (payload) => ({
    videos: Array.isArray(payload?.videos) ? payload.videos.map(normalizeOwnVideo) : [],
    nextBefore: text(payload?.next_before),
  }));
}

export function withdrawCreatorVideo(videoId) {
  return requestApiV1(`/v1/creator/videos/${id(videoId)}`, { method: 'DELETE' }, ignore);
}

export function getCreatorVideos(userId) {
  return requestApiV1(`/v1/creators/${id(userId)}/videos`, {}, (payload) => ({
    isCreator: payload?.is_creator === true,
    videos: Array.isArray(payload?.videos) ? payload.videos.map(normalizePublicVideo).filter((video) => video.source) : [],
  }));
}

/** Creator name for feed videos; videos of Grow itself are simply missing. */
export function lookupFeedCreators(videoIds) {
  return requestApiV1('/v1/creators/feed-lookup', { method: 'POST', body: { video_ids: videoIds } }, (payload) => (
    Array.isArray(payload?.creators)
      ? payload.creators
        .filter((entry) => entry?.video_id && entry?.creator?.id)
        .map((entry) => ({
          videoId: String(entry.video_id),
          creator: { id: String(entry.creator.id), username: text(entry.creator.username) ?? '', avatarUrl: text(entry.creator.avatar_url) },
        }))
      : []
  ));
}

// --- Admin ------------------------------------------------------------------------------------

export function getCreatorVideoQueue({ status = 'open', page = 0, limit = 20 } = {}) {
  return requestApiV1('/v1/admin/creator/videos', { query: { status, page, limit } }, (payload) => ({
    items: Array.isArray(payload?.items) ? payload.items.map(normalizeQueueItem) : [],
    counts: { pending: num(payload?.counts?.pending) ?? 0, needsReview: num(payload?.counts?.needs_review) ?? 0 },
  }));
}

export function decideCreatorVideo(videoId, { decision, reason, note, title }) {
  const body = { decision };
  if (reason?.trim()) body.reason = reason.trim();
  if (note?.trim()) body.note = note.trim();
  if (title?.trim()) body.title = title.trim();
  return requestApiV1(`/v1/admin/creator/videos/${id(videoId)}`, { method: 'PATCH', body }, (payload) => normalizeOwnVideo(payload?.video));
}

export function getCreatorApplications({ status = 'pending', page = 0, limit = 30 } = {}) {
  return requestApiV1('/v1/admin/creator/applications', { query: { ...(status ? { status } : {}), page, limit } }, (payload) => ({
    applications: Array.isArray(payload?.applications) ? payload.applications.map(normalizeApplication) : [],
    hasMore: payload?.pagination?.has_more === true,
  }));
}

export function decideCreatorApplication(applicationId, { decision, reason }) {
  const body = { decision };
  if (decision === 'rejected') body.rejection_reason = reason.trim();
  return requestApiV1(`/v1/admin/creator/applications/${id(applicationId)}`, { method: 'PATCH', body }, (payload) => normalizeApplication(payload?.application));
}

export function getCreators({ status, page = 0, limit = 50 } = {}) {
  return requestApiV1('/v1/admin/creators', { query: { ...(status ? { status } : {}), page, limit } }, (payload) => ({
    creators: Array.isArray(payload?.creators)
      ? payload.creators.map((raw) => ({
        userId: String(raw.user_id),
        username: text(raw.username),
        status: text(raw.status),
        approvedAt: text(raw.approved_at),
        suspendedAt: text(raw.suspended_at),
        suspensionReason: text(raw.suspension_reason),
        liveVideos: num(raw.live_videos) ?? 0,
        openVideos: num(raw.open_videos) ?? 0,
      }))
      : [],
    hasMore: payload?.has_more === true,
  }));
}

export function setCreatorSuspended(userId, { suspended, reason }) {
  const body = suspended ? { status: 'suspended', reason: reason.trim() } : { status: 'approved' };
  return requestApiV1(`/v1/admin/creators/${id(userId)}`, { method: 'PATCH', body }, (payload) => payload?.creator ?? null);
}

// --- Errors -----------------------------------------------------------------------------------

const MESSAGES = {
  CREATOR_APPLICATION_EXISTS: 'Du hast schon einen offenen Antrag. Wir melden uns, sobald er geprüft ist.',
  CREATOR_APPLICATION_COOLDOWN: 'Nach einer Ablehnung kannst du erst nach 30 Tagen einen neuen Antrag stellen.',
  CREATOR_ALREADY_APPROVED: 'Du bist bereits Creator.',
  CREATOR_REQUIRED: 'Nur freigeschaltete Creator können Videos hochladen.',
  CREATOR_SUSPENDED: 'Dein Creator-Zugang ist gerade gesperrt.',
  CREATOR_DAILY_LIMIT: 'Du hast heute schon 3 Videos eingereicht. Morgen geht es weiter.',
  CREATOR_VIDEO_UPLOAD_INVALID: 'Das Video ist noch nicht fertig hochgeladen. Bitte versuch es erneut.',
  CREATOR_VIDEO_ALREADY_DECIDED: 'Über dieses Video wurde bereits entschieden.',
  CREATOR_FEED_STORAGE_UNAVAILABLE: 'Der Feed-Speicher ist auf dem Server noch nicht eingerichtet.',
  CREATOR_NOT_FOUND: 'Diesen Creator gibt es nicht mehr.',
  CREATOR_VIDEO_NOT_FOUND: 'Dieses Video gibt es nicht mehr.',
  RATE_LIMITED: 'Zu viele Versuche. Bitte warte kurz.',
  VALIDATION_ERROR: 'Bitte prüfe deine Eingaben.',
  FORBIDDEN: 'Dafür fehlt dir die Berechtigung.',
  NOT_FOUND: 'Das Creator-Programm ist gerade nicht verfügbar.',
  API_NETWORK_ERROR: 'Keine Verbindung. Bitte prüfe dein Internet.',
};

export function creatorErrorMessage(error, fallback = 'Das hat nicht geklappt. Bitte versuch es erneut.') {
  if (error?.name === 'MediaUploadError' && error.message) return error.message;
  return MESSAGES[error?.code] ?? fallback;
}

export function isCreatorUnavailableError(error) {
  return error?.status === 404 && error?.code === 'NOT_FOUND';
}
