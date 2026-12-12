import { CommunityResponseError, normalizeUserSummary } from './communityNormalizers';

// B7: notes above the avatar (GET /v1/community/notes and PUT /v1/community/notes/me).

export const NOTE_MAX_LENGTH = 60;

function text(value) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, NOTE_MAX_LENGTH) : null;
}

export function normalizeNote(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return null;
  const user = normalizeUserSummary(raw.user);
  const body = text(raw.text);
  if (!user || !body) return null;
  return {
    id: raw.id,
    user,
    text: body,
    createdAt: typeof raw.created_at === 'string' ? raw.created_at : null,
    expiresAt: typeof raw.expires_at === 'string' ? raw.expires_at : null,
    likedByMe: raw.liked_by_me === true,
  };
}

/** Own note: like count and the people who liked it (only the author gets them). */
export function normalizeOwnNote(raw) {
  const note = normalizeNote(raw);
  if (!note) return null;
  return {
    ...note,
    likedByMe: false,
    likeCount: Number.isFinite(raw.like_count) && raw.like_count > 0 ? Math.round(raw.like_count) : 0,
    likers: Array.isArray(raw.likers) ? raw.likers.map(normalizeUserSummary).filter(Boolean) : [],
  };
}

export function normalizeNoteList(payload) {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.notes)) throw new CommunityResponseError();
  return {
    mine: payload.mine ? normalizeOwnNote(payload.mine) : null,
    notes: payload.notes.map(normalizeNote).filter(Boolean),
  };
}

export function normalizeSavedNote(payload) {
  const note = normalizeOwnNote(payload?.note);
  if (!note) throw new CommunityResponseError();
  return note;
}

export function normalizeNoteReply(payload) {
  if (typeof payload?.conversation_id !== 'string' || typeof payload?.message_id !== 'string') throw new CommunityResponseError();
  return { conversationId: payload.conversation_id, messageId: payload.message_id };
}
