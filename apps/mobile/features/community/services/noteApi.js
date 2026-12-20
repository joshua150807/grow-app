import { requestApiV1 } from '../../../services/apiClient';
import { normalizeNoteList, normalizeNoteReply, normalizeSavedNote } from './noteNormalizers';

const notePath = (id) => `/v1/community/notes/${encodeURIComponent(id)}`;

/** B7: own note and the friends' notes (24 hours). */
export function getNotes() {
  return requestApiV1('/v1/community/notes', {}, normalizeNoteList);
}

export function saveMyNote(text) {
  return requestApiV1('/v1/community/notes/me', { method: 'PUT', body: { text } }, normalizeSavedNote);
}

export function deleteMyNote() {
  return requestApiV1('/v1/community/notes/me', { method: 'DELETE' }, (payload) => payload?.deleted === true);
}

export function setNoteLike(noteId, liked) {
  return requestApiV1(`${notePath(noteId)}/like`, { method: 'PUT', body: { liked } }, (payload) => payload?.liked === true);
}

export function replyToNote(noteId, { clientMessageId, body }) {
  return requestApiV1(`${notePath(noteId)}/reply`, {
    method: 'POST',
    body: { client_message_id: clientMessageId, body },
  }, normalizeNoteReply);
}
