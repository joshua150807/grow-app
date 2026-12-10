import { messageTimeKey } from './messageMerge';
import { formatSystemEvent } from './systemEvents';
import { isStoryReaction } from '../../social/utils/storyReactions';
import { imagePreviewText } from './chatImages';

function toDate(value) {
  const key = messageTimeKey(value);
  return key ? new Date(Math.floor(key / 1000)) : null;
}

function pad(value) {
  return String(value).padStart(2, '0');
}

export function formatMessageTime(value) {
  const date = toDate(value);
  if (!date) return '';
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Conversation list timestamp: time today, "Gestern", otherwise dd.MM. */
export function formatConversationTime(value, now = new Date()) {
  const date = toDate(value);
  if (!date) return '';
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const time = date.getTime();
  if (time >= startOfToday) return formatMessageTime(value);
  if (time >= startOfToday - 86_400_000) return 'Gestern';
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.`;
}

export function getConversationTitle(conversation) {
  if (!conversation) return '';
  if (conversation.type === 'group') return conversation.title || 'Gruppe';
  return conversation.peer?.username ? `@${conversation.peer.username}` : 'Unbekannt';
}

export function getLastMessagePreview(conversation, currentUserId) {
  const last = conversation?.lastMessage;
  if (!last) return conversation?.type === 'group' ? 'Gruppe erstellt' : 'Noch keine Nachrichten';
  if (last.deleted) return 'Nachricht gelöscht';
  const prefix = last.senderId && last.senderId === currentUserId ? 'Du: ' : '';
  if (last.kind === 'video_share') return `${prefix}Video geteilt`;
  if (last.kind === 'post_share') return `${prefix}Beitrag geteilt`;
  if (last.kind === 'image') return `${prefix}${imagePreviewText(last.bodyPreview)}`;
  if (last.kind === 'story_reply') {
    const body = (last.bodyPreview || '').replace(/\s+/g, ' ').trim();
    if (isStoryReaction(body)) return `${prefix}Auf Story reagiert ${body}`;
    return `${prefix}${body || 'Auf Story geantwortet'}`;
  }
  if (last.kind === 'system') return formatSystemEvent(last.systemEvent, currentUserId);
  return `${prefix}${(last.bodyPreview || '').replace(/\s+/g, ' ').trim()}`;
}

export function getSendDisabledReason(conversation) {
  if (!conversation || conversation.canSend) return null;
  // S18b message requests.
  if (conversation.request?.status === 'pending') {
    return conversation.request.fromMe
      ? `Deine Anfrage ist gesendet. Du kannst frei schreiben, sobald ${conversation.peer?.username ? `@${conversation.peer.username}` : 'die Person'} sie annimmt.`
      : 'Nimm die Anfrage an, um zu antworten.';
  }
  return conversation.type === 'direct'
    ? 'Ihr seid nicht mehr befreundet. Neue Nachrichten sind deaktiviert.'
    : 'Du kannst in dieser Gruppe gerade keine Nachrichten senden.';
}
