import AsyncStorage from '@react-native-async-storage/async-storage';

import { requestApiV1 } from '../../../services/apiClient';
import { parseTimestamp } from './postNormalizers';
import { SocialResponseError } from './socialNormalizers';

const TYPES = new Set(['like', 'comment', 'follow', 'follow_request', 'follow_accepted', 'story_like', 'tag', 'mention', 'story_mention', 'story_answer']);
const SEEN_KEY = 'grow.social.activitySeenAt.v1';

function text(value) {
  return typeof value === 'string' && value.trim() ? value : null;
}

export function normalizeActivityPage(payload) {
  if (!Array.isArray(payload?.items)) throw new SocialResponseError();
  return {
    items: payload.items
      .filter((raw) => raw && TYPES.has(raw.type) && typeof raw.actor?.id === 'string')
      .map((raw) => ({
        key: `${raw.type}:${raw.actor.id}:${raw.comment_id ?? raw.post_id ?? raw.story_id ?? ''}:${raw.created_at}`,
        type: raw.type,
        createdAt: text(raw.created_at),
        actor: { id: raw.actor.id, username: typeof raw.actor.username === 'string' ? raw.actor.username : '', avatarUrl: text(raw.actor.avatar_url) },
        postId: text(raw.post_id),
        storyId: text(raw.story_id),
        commentId: text(raw.comment_id),
        comment: text(raw.comment),
        thumbUrl: text(raw.thumb_url),
      })),
    nextCursor: text(payload.next_cursor),
  };
}

/** German line for an activity item (without the username, which is shown bold in front). */
export function activityText(item) {
  switch (item.type) {
    case 'like': return 'gefällt dein Beitrag.';
    case 'comment': return item.comment ? `hat kommentiert: „${item.comment}“` : 'hat deinen Beitrag kommentiert.';
    case 'follow': return 'folgt dir jetzt.';
    case 'follow_request': return 'möchte dir folgen.';
    case 'follow_accepted': return 'hat deine Follow-Anfrage angenommen.';
    case 'story_like': return 'gefällt deine Story.';
    // S20
    case 'tag': return 'hat dich in einem Beitrag markiert.';
    case 'mention':
      if (!item.commentId) return 'hat dich in einem Beitrag erwähnt.';
      return item.comment ? `hat dich in einem Kommentar erwähnt: „${item.comment}“` : 'hat dich in einem Kommentar erwähnt.';
    // S17b
    case 'story_mention': return 'hat dich in einer Story erwähnt.';
    case 'story_answer': return item.comment ? `hat auf deine Frage geantwortet: „${item.comment}“` : 'hat auf deine Frage geantwortet.';
    default: return '';
  }
}

/** Something newer than the last time the list was opened (seen time stored on the device). */
export function hasUnseenActivity(items, seenAt) {
  const latest = items?.[0] ? parseTimestamp(items[0].createdAt) : null;
  if (!latest) return false;
  const seen = Number(seenAt);
  return !Number.isFinite(seen) || seen <= 0 || latest.getTime() > seen;
}

export function getActivity(cursor = null) {
  return requestApiV1('/v1/social/activity', { query: cursor ? { cursor } : undefined }, normalizeActivityPage);
}

export async function getActivitySeenAt() {
  try {
    return Number(await AsyncStorage.getItem(SEEN_KEY)) || 0;
  } catch {
    return 0;
  }
}

export async function markActivitySeen(now = Date.now()) {
  try {
    await AsyncStorage.setItem(SEEN_KEY, String(now));
  } catch {
    // Only the badge depends on it.
  }
}
