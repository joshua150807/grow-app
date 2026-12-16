import { requestApiV1 } from '../../../services/apiClient';
import {
  normalizeCommunitySettings,
  normalizeConversationDetails,
  normalizeConversationStatus,
  normalizeCreatedScheduledMessage,
  normalizeGroupAvatarUpload,
  normalizeScheduledMessageList,
  normalizeConversationPage,
  normalizeForwardResults,
  normalizeGifPage,
  normalizeMembership,
  normalizeChatState,
  normalizeMessageRequests,
  normalizePinResponse,
  normalizeMessageChanges,
  normalizeMessagePage,
  normalizeReactionList,
  normalizeSentMessage,
  normalizeUnreadCount,
} from './conversationNormalizers';

const ignore = () => null;
const conversationPath = (id) => `/v1/conversations/${encodeURIComponent(id)}`;

/** B3: view 'main' (pinned on top, no archive) or 'archived'; without view the old list. */
export function getConversations({ cursor, limit, view } = {}) {
  return requestApiV1('/v1/conversations', { query: { cursor, limit, view } }, normalizeConversationPage);
}

/** B3: change: { pinned?: boolean, archived?: boolean }. */
export function setChatState(conversationId, change) {
  return requestApiV1(`${conversationPath(conversationId)}/state`, {
    method: 'PATCH',
    body: change,
  }, normalizeChatState);
}

export function getUnreadCount() {
  return requestApiV1('/v1/conversations/unread-count', {}, normalizeUnreadCount);
}

/** S18b: story replies from people who are not friends wait here until accepted. */
export function getMessageRequests() {
  return requestApiV1('/v1/conversations/requests', {}, normalizeMessageRequests);
}

export function acceptMessageRequest(conversationId) {
  return requestApiV1(`${conversationPath(conversationId)}/request/accept`, { method: 'POST' }, normalizeConversationDetails);
}

export function declineMessageRequest(conversationId) {
  return requestApiV1(`${conversationPath(conversationId)}/request/decline`, { method: 'POST' }, ignore);
}

export function openDirectConversation(userId) {
  return requestApiV1('/v1/conversations/direct', { method: 'POST', body: { user_id: userId } }, normalizeConversationDetails);
}

export function getConversation(conversationId) {
  return requestApiV1(conversationPath(conversationId), {}, normalizeConversationDetails);
}

export function getMessages(conversationId, { before, after, limit } = {}) {
  return requestApiV1(`${conversationPath(conversationId)}/messages`, { query: { before, after, limit } }, normalizeMessagePage);
}

export function sendTextMessage(conversationId, { clientMessageId, body, replyToId = null }) {
  return requestApiV1(`${conversationPath(conversationId)}/messages`, {
    method: 'POST',
    body: { client_message_id: clientMessageId, kind: 'text', body, ...(replyToId ? { reply_to_id: replyToId } : {}) },
  }, normalizeSentMessage);
}

/** B4: album of 1–10 confirmed chat uploads with an optional caption. */
export function sendImageMessage(conversationId, { clientMessageId, uploadIds, caption = '' }) {
  const body = typeof caption === 'string' ? caption.trim() : '';
  return requestApiV1(`${conversationPath(conversationId)}/messages`, {
    method: 'POST',
    body: { client_message_id: clientMessageId, kind: 'image', upload_ids: uploadIds, ...(body ? { body } : {}) },
  }, normalizeSentMessage);
}

/** B5: voice message from a confirmed chat audio upload, with its waveform (0..100, at most 64 bars). */
export function sendVoiceMessage(conversationId, { clientMessageId, uploadId, waveform = [] }) {
  return requestApiV1(`${conversationPath(conversationId)}/messages`, {
    method: 'POST',
    body: { client_message_id: clientMessageId, kind: 'voice', upload_id: uploadId, waveform: Array.isArray(waveform) ? waveform.slice(0, 64) : [] },
  }, normalizeSentMessage);
}

/** B6: GIF or sticker by its GIPHY id (the backend loads it itself). */
export function sendGifMessage(conversationId, { clientMessageId, gifId }) {
  return requestApiV1(`${conversationPath(conversationId)}/messages`, {
    method: 'POST',
    body: { client_message_id: clientMessageId, kind: 'gif', gif_id: gifId },
  }, normalizeSentMessage);
}

/** B6: whether GIFs are set up on the backend. */
export function getGifStatus() {
  return requestApiV1('/v1/gifs/status', {}, (payload) => ({ enabled: payload?.gifs?.enabled === true }));
}

/** B6: GIF picker: trending without q, search with q. */
export function getGifs({ type = 'gif', q = '', cursor = null } = {}) {
  const query = { type, ...(q.trim() ? { q: q.trim() } : {}), ...(cursor ? { cursor } : {}) };
  return requestApiV1('/v1/gifs', { query }, normalizeGifPage);
}

// B2a: changes of loaded messages (recalls, reactions) since a changes cursor.
export function getMessageChanges(conversationId, since) {
  return requestApiV1(`${conversationPath(conversationId)}/messages/changes`, { query: { since } }, normalizeMessageChanges);
}

const messagePath = (conversationId, messageId) => `${conversationPath(conversationId)}/messages/${encodeURIComponent(messageId)}`;

export function setMessageReaction(conversationId, messageId, emoji) {
  return requestApiV1(`${messagePath(conversationId, messageId)}/reaction`, { method: 'PUT', body: { emoji } }, ignore);
}

export function removeMessageReaction(conversationId, messageId) {
  return requestApiV1(`${messagePath(conversationId, messageId)}/reaction`, { method: 'DELETE' }, ignore);
}

export function getMessageReactions(conversationId, messageId) {
  return requestApiV1(`${messagePath(conversationId, messageId)}/reactions`, {}, normalizeReactionList);
}

/** B5: the voice message was played ("angehört"). */
export function markVoicePlayed(conversationId, messageId) {
  return requestApiV1(`${messagePath(conversationId, messageId)}/played`, { method: 'POST' }, ignore);
}

export function hideMessageForMe(conversationId, messageId) {
  return requestApiV1(`${messagePath(conversationId, messageId)}/hide`, { method: 'POST' }, ignore);
}

export function getScheduledMessages(conversationId) {
  return requestApiV1(`${conversationPath(conversationId)}/scheduled-messages`, {}, normalizeScheduledMessageList);
}

export function scheduleTextMessage(conversationId, { clientMessageId, body, sendAt }) {
  return requestApiV1(`${conversationPath(conversationId)}/scheduled-messages`, {
    method: 'POST',
    body: { client_message_id: clientMessageId, body, send_at: sendAt },
  }, normalizeCreatedScheduledMessage);
}

export function cancelScheduledMessage(conversationId, scheduledId) {
  return requestApiV1(
    `${conversationPath(conversationId)}/scheduled-messages/${encodeURIComponent(scheduledId)}`,
    { method: 'DELETE' },
    ignore,
  );
}

export function markConversationRead(conversationId, messageId) {
  return requestApiV1(`${conversationPath(conversationId)}/read`, { method: 'POST', body: { message_id: messageId } }, ignore);
}

export function setConversationMute(conversationId, mutedUntil) {
  return requestApiV1(`${conversationPath(conversationId)}/membership`, {
    method: 'PATCH',
    body: { muted_until: mutedUntil },
  }, (payload) => payload?.membership ?? null);
}

export function deleteMessage(conversationId, messageId) {
  return requestApiV1(`${conversationPath(conversationId)}/messages/${encodeURIComponent(messageId)}`, { method: 'DELETE' }, ignore);
}

export function createGroup({ title, memberIds }) {
  return requestApiV1('/v1/conversations/group', {
    method: 'POST',
    body: { title, member_ids: memberIds },
  }, normalizeConversationDetails);
}

export function renameGroup(conversationId, title) {
  return requestApiV1(conversationPath(conversationId), { method: 'PATCH', body: { title } }, normalizeConversationDetails);
}

/** Owner only: description (empty text removes it) and/or title. */
export function updateGroup(conversationId, { title, description } = {}) {
  const body = {};
  if (title !== undefined) body.title = title;
  if (description !== undefined) body.description = description;
  return requestApiV1(conversationPath(conversationId), { method: 'PATCH', body }, normalizeConversationDetails);
}

export function createGroupAvatarUpload(conversationId, mimeType) {
  return requestApiV1(`${conversationPath(conversationId)}/avatar/upload`, {
    method: 'POST',
    body: { mime_type: mimeType },
  }, normalizeGroupAvatarUpload);
}

export function confirmGroupAvatar(conversationId, path) {
  return requestApiV1(`${conversationPath(conversationId)}/avatar/confirm`, {
    method: 'POST',
    body: { path },
  }, normalizeConversationDetails);
}

export function deleteGroupAvatar(conversationId) {
  return requestApiV1(`${conversationPath(conversationId)}/avatar`, { method: 'DELETE' }, normalizeConversationDetails);
}

export function addGroupMembers(conversationId, userIds) {
  return requestApiV1(`${conversationPath(conversationId)}/members`, {
    method: 'POST',
    body: { user_ids: userIds },
  }, normalizeConversationDetails);
}

export function removeGroupMember(conversationId, userId) {
  return requestApiV1(`${conversationPath(conversationId)}/members/${encodeURIComponent(userId)}`, { method: 'DELETE' }, ignore);
}

// B2b: notification level (Alle · Erwähnungen · Aus).
export function setNotifyLevel(conversationId, level) {
  return requestApiV1(`${conversationPath(conversationId)}/membership`, {
    method: 'PATCH',
    body: { notify_level: level },
  }, normalizeMembership);
}

/** B2b: owner only. role: 'admin' | 'member'. */
export function setMemberRole(conversationId, userId, role) {
  return requestApiV1(`${conversationPath(conversationId)}/members/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    body: { role },
  }, normalizeConversationDetails);
}

/** B2b: own text messages, up to 15 minutes after sending. */
export function editMessage(conversationId, messageId, body) {
  return requestApiV1(`${conversationPath(conversationId)}/messages/${encodeURIComponent(messageId)}`, {
    method: 'PATCH',
    body: { body },
  }, normalizeSentMessage);
}

/** B2b: targets [{ conversationId, clientMessageId }], at most 5. */
export function forwardMessage(conversationId, messageId, targets) {
  return requestApiV1(`${conversationPath(conversationId)}/messages/${encodeURIComponent(messageId)}/forward`, {
    method: 'POST',
    body: { targets: targets.map((target) => ({ conversation_id: target.conversationId, client_message_id: target.clientMessageId })) },
  }, normalizeForwardResults);
}

export function pinMessage(conversationId, messageId) {
  return requestApiV1(`${conversationPath(conversationId)}/pins`, { method: 'PUT', body: { message_id: messageId } }, normalizePinResponse);
}

export function unpinMessage(conversationId, messageId) {
  return requestApiV1(`${conversationPath(conversationId)}/pins/${encodeURIComponent(messageId)}`, { method: 'DELETE' }, normalizePinResponse);
}

export function leaveConversation(conversationId) {
  return requestApiV1(`${conversationPath(conversationId)}/leave`, { method: 'POST' }, ignore);
}

// B1: read state and online status of an open chat.
export function getConversationStatus(conversationId) {
  return requestApiV1(`${conversationPath(conversationId)}/status`, {}, normalizeConversationStatus);
}

// B1: "I am active" heartbeat; at most once a minute from the app.
// B9: also sends the device time zone (e.g. Europe/Berlin) for "Aus deiner Region" suggestions.
export function sendPresenceHeartbeat() {
  const timeZone = deviceTimeZone();
  const options = timeZone ? { method: 'POST', body: { time_zone: timeZone } } : { method: 'POST' };
  return requestApiV1('/v1/community/presence', options, ignore);
}

export function deviceTimeZone() {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof zone === 'string' && zone.length > 0 && zone.length <= 64 ? zone : null;
  } catch {
    return null;
  }
}

export function getCommunitySettings() {
  return requestApiV1('/v1/community/settings', {}, normalizeCommunitySettings);
}

export function updateCommunitySettings({ showActivity, readReceipts, messagePermission, allowSuggestions } = {}) {
  const body = {};
  if (typeof allowSuggestions === 'boolean') body.allow_suggestions = allowSuggestions;
  if (typeof messagePermission === 'string') body.message_permission = messagePermission;
  if (typeof showActivity === 'boolean') body.show_activity = showActivity;
  if (typeof readReceipts === 'boolean') body.read_receipts = readReceipts;
  return requestApiV1('/v1/community/settings', { method: 'PATCH', body }, normalizeCommunitySettings);
}
