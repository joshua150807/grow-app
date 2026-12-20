import { getCommunityErrorMessage } from './communityErrors';

export const MAX_SHARE_TARGETS = 10;

/**
 * Recent chats first (only those I can write in), then friends without a direct chat yet.
 * Each option has a stable key used for selection.
 */
export function buildShareOptions(conversations = [], friends = []) {
  const options = [];
  const peersWithChat = new Set();

  for (const conversation of conversations) {
    if (!conversation?.canSend) continue;
    if (conversation.type === 'direct' && conversation.peer?.id) peersWithChat.add(conversation.peer.id);
    options.push({
      key: `c:${conversation.id}`,
      type: conversation.type,
      label: conversation.type === 'group' ? conversation.title || 'Gruppe' : `@${conversation.peer?.username ?? 'unbekannt'}`,
      avatarUrl: conversation.type === 'direct' ? conversation.peer?.avatarUrl ?? null : null,
      username: conversation.peer?.username ?? null,
      target: { conversation_id: conversation.id },
    });
  }

  for (const friend of friends) {
    if (!friend?.id || peersWithChat.has(friend.id)) continue;
    options.push({
      key: `u:${friend.id}`,
      type: 'direct',
      label: `@${friend.username}`,
      avatarUrl: friend.avatarUrl ?? null,
      username: friend.username,
      target: { user_id: friend.id },
    });
  }

  return options;
}

export function filterShareOptions(options, query) {
  const needle = typeof query === 'string' ? query.trim().replace(/^@/, '').toLowerCase() : '';
  if (!needle) return options;
  return options.filter((option) => option.label.toLowerCase().replace(/^@/, '').includes(needle));
}

/** Returns the next selection; ignores additions beyond the limit. */
export function toggleShareSelection(selection, key, max = MAX_SHARE_TARGETS) {
  const next = new Set(selection);
  if (next.has(key)) {
    next.delete(key);
  } else if (next.size < max) {
    next.add(key);
  }
  return next;
}

export function selectedTargets(options, selection) {
  return options.filter((option) => selection.has(option.key)).map((option) => option.target);
}

export function summarizeShareResult({ sentCount, results }, noun = 'Video') {
  const failed = results.filter((result) => result.status === 'failed');
  if (sentCount > 0 && failed.length === 0) {
    return { tone: 'success', message: sentCount === 1 ? `${noun} geteilt.` : `${noun} an ${sentCount} Chats geteilt.` };
  }
  if (sentCount > 0) {
    return { tone: 'warning', message: `An ${sentCount} geteilt, ${failed.length} fehlgeschlagen.` };
  }
  return { tone: 'error', message: getCommunityErrorMessage({ code: failed[0]?.errorCode }, `${noun} konnte nicht geteilt werden.`) };
}
