// B2a (docs/community/b2-plan.md): replies, reactions, changes of loaded messages.

import { imagePreviewText } from './chatImages';

const PREVIEW_MAX = 90;

/** The emoji the current user reacted with, or null. */
export function myReaction(reactions) {
  return (Array.isArray(reactions) ? reactions : []).find((item) => item.mine)?.emoji ?? null;
}

/**
 * Optimistic reaction change. Same emoji again removes it, another emoji replaces it
 * (one reaction per person). Most used first, like the backend.
 */
export function applyReaction(reactions, emoji) {
  const list = (Array.isArray(reactions) ? reactions : []).map((item) => ({ ...item }));
  const previous = myReaction(list);
  const next = previous === emoji ? null : emoji;

  const result = [];
  for (const item of list) {
    if (item.mine) {
      const count = item.count - 1;
      if (count > 0) result.push({ ...item, count, mine: false });
    } else {
      result.push(item);
    }
  }
  if (next) {
    const existing = result.find((item) => item.emoji === next);
    if (existing) {
      existing.count += 1;
      existing.mine = true;
    } else {
      result.push({ emoji: next, count: 1, mine: true });
    }
  }
  // Stable: ties keep their current order.
  return { reactions: result.map((item, index) => ({ item, index })).sort((a, b) => (b.item.count - a.item.count) || (a.index - b.index)).map(({ item }) => item), emoji: next };
}

/** Pill under a bubble: up to three emojis and the total. */
export function reactionPill(reactions) {
  const list = Array.isArray(reactions) ? reactions.filter((item) => item.count > 0) : [];
  const total = list.reduce((sum, item) => sum + item.count, 0);
  return { emojis: list.slice(0, 3).map((item) => item.emoji), total, mine: list.some((item) => item.mine) };
}

function shorten(text) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  return clean.length > PREVIEW_MAX ? `${clean.slice(0, PREVIEW_MAX - 1)}…` : clean;
}

/** One-line text of a quoted message. */
export function replyPreviewText(replyTo) {
  if (!replyTo) return '';
  if (replyTo.deleted) return 'Nachricht gelöscht';
  if (replyTo.available === false) return 'Nachricht nicht verfügbar';
  if (replyTo.kind === 'video_share') return replyTo.body ? `Seed · ${shorten(replyTo.body)}` : 'Seed';
  if (replyTo.kind === 'post_share') return replyTo.body ? `Beitrag · ${shorten(replyTo.body)}` : 'Beitrag';
  if (replyTo.kind === 'story_reply') return replyTo.body ? shorten(replyTo.body) : 'Antwort auf einen Moment';
  if (replyTo.kind === 'image') return imagePreviewText(shorten(replyTo.body));
  return shorten(replyTo.body);
}

/** Quote for an optimistic reply, built from the loaded message. */
export function buildReplyTo(message) {
  if (!message) return null;
  return {
    id: message.id,
    sender: message.sender ? { id: message.sender.id, username: message.sender.username ?? null } : null,
    kind: message.kind,
    body: message.deleted ? null : (message.body ?? message.video?.title ?? message.post?.preview?.caption ?? null),
    deleted: Boolean(message.deleted),
    available: true,
  };
}

/** Can this message be quoted / get reactions? */
export function canInteract(message) {
  return Boolean(message) && message.status === 'sent' && !message.deleted && message.kind !== 'system';
}

/**
 * Applies changed messages (recalls, reactions) to the loaded list. Unknown ids are
 * ignored: they belong to pages that are not loaded and arrive with them later.
 */
export function applyMessageChanges(current, changed) {
  if (!Array.isArray(changed) || changed.length === 0) return current;
  const byId = new Map(changed.filter((message) => message?.id).map((message) => [message.id, message]));
  let touched = false;
  const next = current.map((message) => {
    const update = byId.get(message.id);
    if (!update) return message;
    touched = true;
    return { ...message, ...update, status: message.status };
  });
  return touched ? next : current;
}

const RECENT_MAX = 16;

/** Recently used emojis: newest first, no duplicates, at most 16. */
export function pushRecentEmoji(list, emoji) {
  if (!emoji) return Array.isArray(list) ? list : [];
  const rest = (Array.isArray(list) ? list : []).filter((item) => item !== emoji);
  return [emoji, ...rest].slice(0, RECENT_MAX);
}

// B2b: edit, forward, pin.
export const EDIT_WINDOW_MS = 15 * 60 * 1000;
export const MAX_FORWARD_TARGETS = 5;
export const MAX_PINS = 3;

function timeOf(value) {
  const time = Date.parse(String(value ?? '').replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/\+00$/, 'Z'));
  return Number.isFinite(time) ? time : null;
}

/** Own text message (B4: or photo caption), sent, not recalled, at most 15 minutes old (the backend checks again). */
export function canEdit(message, currentUserId, now = Date.now()) {
  if (!canInteract(message) || !['text', 'image'].includes(message.kind) || !currentUserId || message.sender?.id !== currentUserId) return false;
  const created = timeOf(message.createdAt);
  return created !== null && now - created < EDIT_WINDOW_MS;
}

/** Text, Seed, post, photo, (B5) voice and (B6) GIF messages; story replies and system messages stay in their chat. */
export function canForward(message) {
  if (message?.kind === 'image' && !(message.images ?? []).some((image) => image.state !== 'removed')) return false;
  if (message?.kind === 'voice' && !message.voice?.url) return false;
  if (message?.kind === 'gif' && !message.gif) return false;
  return canInteract(message) && ['text', 'video_share', 'post_share', 'image', 'voice', 'gif'].includes(message.kind);
}

/** Direct chats: both. Groups: owner and admins. */
export function canPinIn(conversation) {
  if (!conversation || conversation.removed) return false;
  return conversation.type !== 'group' || conversation.myRole === 'owner' || conversation.myRole === 'admin';
}

export function isPinned(conversation, messageId) {
  return (conversation?.pinnedMessages ?? []).some((pin) => pin.messageId === messageId);
}

/** One line for the pin bar. */
export function pinPreviewText(pin) {
  if (!pin) return '';
  if (pin.kind === 'video_share') return pin.body ? `Seed · ${shorten(pin.body)}` : 'Seed';
  if (pin.kind === 'post_share') return pin.body ? `Beitrag · ${shorten(pin.body)}` : 'Beitrag';
  if (pin.kind === 'story_reply') return pin.body ? shorten(pin.body) : 'Antwort auf einen Moment';
  if (pin.kind === 'image') return imagePreviewText(shorten(pin.body));
  return shorten(pin.body);
}

/** Optimistic edit of a loaded message. */
export function applyEdit(current, messageId, body) {
  return current.map((message) => (message.id !== messageId ? message : (
    message.kind === 'image' ? { ...message, body, caption: body, edited: true } : { ...message, body, edited: true }
  )));
}

/** "An 2 Chats weitergeleitet" or the error of the first failed chat. */
export function summarizeForward(results) {
  const list = Array.isArray(results) ? results : [];
  const sent = list.filter((item) => item.ok).length;
  const failed = list.length - sent;
  if (sent && !failed) return { tone: 'success', message: sent === 1 ? 'Weitergeleitet.' : `An ${sent} Chats weitergeleitet.` };
  if (sent) return { tone: 'warning', message: `An ${sent} weitergeleitet, ${failed} fehlgeschlagen.` };
  return { tone: 'error', code: list[0]?.errorCode ?? null, message: 'Nachricht konnte nicht weitergeleitet werden.' };
}

const MENTION_SUGGESTIONS = 5;

/** B2b: group members whose name starts with what follows the "@" (all after a bare "@"). */
export function mentionSuggestions(candidates, query) {
  const needle = String(query ?? '').toLowerCase();
  return (Array.isArray(candidates) ? candidates : [])
    .filter((candidate) => candidate?.username && candidate.username.toLowerCase().startsWith(needle))
    .slice(0, MENTION_SUGGESTIONS);
}
