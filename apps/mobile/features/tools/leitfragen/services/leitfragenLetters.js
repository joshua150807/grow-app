import { ApiError, requestApiV1 } from '../../../../services/apiClient';
import { createClientMessageId } from '../../../community/services/clientMessageId';

// „Brief an mich“ läuft nur über das Backend (/v1). Der Server gibt den Text erst ab dem
// Stichtag heraus, die App kann einen versiegelten Brief also gar nicht anzeigen.

function parseLetter(letter) {
  if (!letter || typeof letter.id !== 'string' || typeof letter.deliver_at !== 'string') {
    throw new ApiError('Letter response is invalid.', { code: 'LEITFRAGEN_LETTER_INVALID_RESPONSE' });
  }
  return {
    id: letter.id,
    deliverAt: letter.deliver_at,
    openedAt: letter.opened_at ?? null,
    createdAt: letter.created_at ?? null,
    sealed: letter.sealed !== false,
    body: typeof letter.body === 'string' ? letter.body : null,
  };
}

export function createLetterClientId() {
  return createClientMessageId().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
}

export async function getLeitfragenLetters() {
  return requestApiV1('/v1/leitfragen/letters', { method: 'GET' }, (payload) => {
    if (!Array.isArray(payload?.letters)) {
      throw new ApiError('Letters response is invalid.', { code: 'LEITFRAGEN_LETTER_INVALID_RESPONSE' });
    }
    return payload.letters.map(parseLetter);
  });
}

export async function createLeitfragenLetter({ clientLetterId, body, deliverAt }) {
  return requestApiV1('/v1/leitfragen/letters', {
    method: 'POST',
    body: {
      client_letter_id: clientLetterId,
      body,
      deliver_at: deliverAt.toISOString(),
    },
  }, payload => parseLetter(payload?.letter));
}

export async function openLeitfragenLetter(letterId) {
  return requestApiV1(`/v1/leitfragen/letters/${encodeURIComponent(letterId)}/open`, { method: 'POST' },
    payload => parseLetter(payload?.letter));
}

export async function deleteLeitfragenLetter(letterId) {
  return requestApiV1(`/v1/leitfragen/letters/${encodeURIComponent(letterId)}`, { method: 'DELETE' }, () => null);
}

export function getLetterErrorMessage(error) {
  switch (error?.code) {
    case 'LEITFRAGEN_NOT_COMPLETED':
      return 'Beantworte zuerst alle Leitfragen, dann kannst du deinen Brief schreiben.';
    case 'LEITFRAGEN_LETTER_ALREADY_SEALED':
      return 'Du hast schon einen versiegelten Brief. Wenn er angekommen ist, kannst du einen neuen schreiben.';
    case 'LEITFRAGEN_LETTER_NOT_FOUND':
      return 'Dieser Brief wurde nicht gefunden.';
    case 'API_NETWORK_ERROR':
      return 'Keine Verbindung. Bitte versuche es gleich noch einmal.';
    default:
      if (error?.status === 429) return 'Zu viele Versuche. Bitte warte einen Moment.';
      return 'Das hat nicht geklappt. Bitte versuche es erneut.';
  }
}
