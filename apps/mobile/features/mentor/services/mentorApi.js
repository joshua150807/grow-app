import { fetch as streamingFetch } from 'expo/fetch';

import { getApiRequestContext, ProfileApiError, requestProfileV1 } from '../../profile/services/profiles';
import {
  createMentorSseParser,
  getMentorErrorMessage,
  normalizeMentorConversation,
  normalizeMentorAction,
  normalizeMentorFeedback,
  normalizeMentorConversationList,
  normalizeMentorMemory,
  normalizeMentorMemoryList,
  normalizeMentorMessagePage,
  normalizeMentorSendResult,
  normalizeMentorSettings,
  normalizeMentorUsage,
} from './mentorNormalizers';

// Client-side feature flag. When false the app keeps showing the original
// mentor placeholder, so OTA updates do not change the running beta.
const MENTOR_API_ENABLED = process.env.EXPO_PUBLIC_MENTOR_API_ENABLED === 'true';

export const MENTOR_MESSAGE_MAX_LENGTH = 4000;

export class MentorApiError extends Error {
  constructor(message, { status = null, code = null, details = null } = {}) {
    super(message);
    this.name = 'MentorApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  /** Backend has the mentor routes switched off (feature flag). */
  get isUnavailable() {
    return this.status === 404 && this.code === 'NOT_FOUND';
  }

  /** The backend says Grow Premium would unlock (more) mentor messages. */
  get upgradeAvailable() {
    return this.details?.upgrade_available === true;
  }

  get userMessage() {
    return getMentorErrorMessage(this.code, {
      resetsAt: this.details?.usage?.resets_at ?? null,
      upgradeAvailable: this.upgradeAvailable,
    });
  }
}

export function isMentorApiEnabled() {
  return MENTOR_API_ENABLED;
}

async function requestMentor(path, options, normalize) {
  try {
    return await requestProfileV1(path, options, normalize);
  } catch (error) {
    if (error instanceof ProfileApiError) {
      throw new MentorApiError('Mentor request failed.', {
        status: error.status,
        code: error.code,
        details: error.details,
      });
    }
    if (error?.code === 'MENTOR_API_INVALID_RESPONSE') {
      throw new MentorApiError(error.message, { code: error.code });
    }
    throw error;
  }
}

function jsonRequest(method, body) {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

export function getMentorSettings() {
  return requestMentor('/v1/mentor/settings', { method: 'GET' }, normalizeMentorSettings);
}

export function grantMentorConsent(version = 'v1') {
  return requestMentor('/v1/mentor/consent', jsonRequest('PUT', { version }), normalizeMentorSettings);
}

export function withdrawMentorConsent() {
  return requestMentor('/v1/mentor/consent', { method: 'DELETE' }, normalizeMentorSettings);
}

export function getMentorUsage() {
  return requestMentor('/v1/mentor/usage', { method: 'GET' }, normalizeMentorUsage);
}

export function listMentorConversations({ page = 0, limit = 20 } = {}) {
  return requestMentor(
    `/v1/mentor/conversations?limit=${limit}&page=${page}`,
    { method: 'GET' },
    normalizeMentorConversationList,
  );
}

export function listMentorMessages(conversationId, { before = null, limit = 50 } = {}) {
  const query = before ? `limit=${limit}&before=${encodeURIComponent(before)}` : `limit=${limit}`;
  return requestMentor(
    `/v1/mentor/conversations/${encodeURIComponent(conversationId)}/messages?${query}`,
    { method: 'GET' },
    normalizeMentorMessagePage,
  );
}

export function sendMentorMessage({ conversationId = null, content }) {
  const body = { content };
  if (conversationId) body.conversation_id = conversationId;
  return requestMentor('/v1/mentor/messages', jsonRequest('POST', body), normalizeMentorSendResult);
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * P4: sends a message and streams the reply. onDelta(text) receives the reply as it is
 * written; the resolved value is the same as sendMentorMessage (stored messages). Falls back
 * to the normal request when the backend has no stream route or the runtime cannot stream.
 */
export async function streamMentorMessage({ conversationId = null, content, onDelta, signal } = {}) {
  const body = { content };
  if (conversationId) body.conversation_id = conversationId;

  let context;
  try {
    context = await getApiRequestContext();
  } catch (error) {
    if (error instanceof ProfileApiError) {
      throw new MentorApiError('Mentor request failed.', { status: error.status, code: error.code });
    }
    throw error;
  }

  let response;
  try {
    response = await streamingFetch(`${context.baseUrl}/v1/mentor/messages/stream`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${context.accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch {
    throw new MentorApiError('Mentor request failed.', { code: 'PROFILE_API_NETWORK_ERROR' });
  }

  if (!response.ok) {
    const payload = await readJson(response);
    const code = payload?.error?.code ?? null;
    // Older backend without the stream route: use the normal request.
    if (response.status === 404 && code === 'NOT_FOUND') return sendMentorMessage({ conversationId, content });
    throw new MentorApiError('Mentor request failed.', {
      status: response.status,
      code: code ?? 'PROFILE_API_REQUEST_FAILED',
      details: payload?.error?.details ?? null,
    });
  }

  let result = null;
  let streamError = null;
  const parser = createMentorSseParser(({ event, data }) => {
    if (event === 'delta' && typeof data?.text === 'string') onDelta?.(data.text);
    else if (event === 'done') result = normalizeMentorSendResult(data);
    else if (event === 'error') streamError = data?.error ?? {};
  });

  try {
    const reader = response.body?.getReader?.();
    if (reader) {
      const decoder = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        parser.push(decoder.decode(value, { stream: true }));
      }
    } else {
      parser.push(await response.text());
    }
    parser.end();
  } catch (error) {
    if (error?.code === 'MENTOR_API_INVALID_RESPONSE') {
      throw new MentorApiError(error.message, { code: error.code });
    }
    throw new MentorApiError('Mentor request failed.', { code: 'PROFILE_API_NETWORK_ERROR' });
  }

  if (streamError) {
    throw new MentorApiError('Mentor request failed.', {
      code: streamError.code ?? 'MENTOR_PROVIDER_UNAVAILABLE',
      details: streamError.details ?? null,
    });
  }
  if (!result) {
    throw new MentorApiError('Mentor stream ended early.', { code: 'MENTOR_PROVIDER_UNAVAILABLE' });
  }
  return result;
}

export function renameMentorConversation(conversationId, title) {
  return requestMentor(
    `/v1/mentor/conversations/${encodeURIComponent(conversationId)}`,
    jsonRequest('PATCH', { title }),
    (payload) => normalizeMentorConversation(payload?.conversation),
  );
}

export function deleteMentorConversation(conversationId) {
  return requestMentor(
    `/v1/mentor/conversations/${encodeURIComponent(conversationId)}`,
    { method: 'DELETE' },
    () => null,
  );
}

export function updateMentorSettings({
  memoryEnabled, journalAccessEnabled, notesAccessEnabled, weeklyReviewEnabled, persona,
} = {}) {
  const body = {};
  if (typeof memoryEnabled === 'boolean') body.memory_enabled = memoryEnabled;
  if (typeof journalAccessEnabled === 'boolean') body.journal_access_enabled = journalAccessEnabled;
  if (typeof notesAccessEnabled === 'boolean') body.notes_access_enabled = notesAccessEnabled;
  if (typeof weeklyReviewEnabled === 'boolean') body.weekly_review_enabled = weeklyReviewEnabled;
  if (typeof persona === 'string') body.persona = persona;
  return requestMentor('/v1/mentor/settings', jsonRequest('PATCH', body), normalizeMentorSettings);
}

export function listMentorMemories() {
  return requestMentor('/v1/mentor/memories', { method: 'GET' }, normalizeMentorMemoryList);
}

export function updateMentorMemory(memoryId, { content, status } = {}) {
  const body = {};
  if (content !== undefined) body.content = content;
  if (status !== undefined) body.status = status;
  return requestMentor(
    `/v1/mentor/memories/${encodeURIComponent(memoryId)}`,
    jsonRequest('PATCH', body),
    (payload) => normalizeMentorMemory(payload?.memory),
  );
}

export function deleteMentorMemory(memoryId) {
  return requestMentor(
    `/v1/mentor/memories/${encodeURIComponent(memoryId)}`,
    { method: 'DELETE' },
    () => null,
  );
}

export function deleteAllMentorMemories() {
  return requestMentor('/v1/mentor/memories', { method: 'DELETE' }, () => null);
}

/** P4c: rating 'up' | 'down' | null (removes), reason only with 'down'. */
export function setMentorMessageFeedback(messageId, { rating, reason = null }) {
  const body = { rating };
  if (rating === 'down' && reason) body.reason = reason;
  return requestMentor(
    `/v1/mentor/messages/${encodeURIComponent(messageId)}/feedback`,
    jsonRequest('PUT', body),
    (payload) => normalizeMentorFeedback(payload?.feedback),
  );
}

export function confirmMentorAction(actionId) {
  return requestMentor(
    `/v1/mentor/actions/${encodeURIComponent(actionId)}/confirm`,
    { method: 'POST' },
    (payload) => normalizeMentorAction(payload?.action),
  );
}

export function rejectMentorAction(actionId) {
  return requestMentor(
    `/v1/mentor/actions/${encodeURIComponent(actionId)}/reject`,
    { method: 'POST' },
    (payload) => normalizeMentorAction(payload?.action),
  );
}
