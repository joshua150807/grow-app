const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isId(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

/** Maps push payload data (set by the backend notifier) to an in-app route. */
export function getNotificationRoute(data) {
  if (!data || typeof data !== 'object') return null;
  switch (data.type) {
    case 'chat_message':
      return isId(data.conversation_id) ? `/chat/${data.conversation_id}` : '/community';
    // S18b: open the request itself (Accept / Delete / Block).
    case 'message_request':
      return isId(data.conversation_id) ? `/chat/${data.conversation_id}` : '/community/message-requests';
    case 'friend_request':
      return '/community/requests';
    case 'friend_accepted':
      return isId(data.user_id) ? `/user/${data.user_id}` : '/community';
    // B7: a heart on the own note opens the chats tab with the note row.
    case 'note_like':
      return '/community';
    case 'admin_report':
      return '/admin-reports';
    case 'admin_moderation':
      return '/admin-social-moderation';
    // Social-Profil (S14): comments open the thread, follows the profile, requests the list.
    case 'social_comment':
      return isId(data.post_id) ? `/social/post/comments/${data.post_id}` : '/social/activity';
    case 'social_follow':
    case 'social_follow_accepted':
      return isId(data.user_id) ? `/user/${data.user_id}` : '/social/activity';
    case 'social_follow_request':
      return '/social/requests';
    case 'social_like':
    // S20: tags and mentions open the post.
    case 'social_tag':
    case 'social_mention':
      return isId(data.post_id) ? `/social/post/${data.post_id}` : '/social/activity';
    // S17b: an @ sticker opens the author's stories, a new answer the own answer list.
    case 'social_story_mention':
      return isId(data.user_id) ? `/social/stories/${data.user_id}` : '/social/activity';
    case 'social_story_answer':
      return isId(data.story_id) ? `/social/stories/viewers/${data.story_id}?question=1&tab=answers` : '/social/activity';
    // C3: invitations, reached goals and reminders open the challenge.
    case 'challenge_invite':
    case 'challenge_goal':
    case 'challenge_reminder':
    // C4: the result the morning after and a cancelled challenge.
    case 'challenge_result':
    case 'challenge_cancelled':
      return isId(data.challenge_id) ? `/community/challenge/${data.challenge_id}` : '/community';
    // KI Mentor P3: the weekly review opens its chat.
    case 'mentor_weekly_review':
      return isId(data.conversation_id) ? `/tools/mentor-chat?conversationId=${data.conversation_id}` : '/tools/mentor';
    default:
      return null;
  }
}

/** Foreground: hide banners for the chat that is already open. */
export function shouldShowForegroundNotification(data, activeConversationId) {
  return !(data?.type === 'chat_message' && data.conversation_id && data.conversation_id === activeConversationId);
}

export const PUSH_PROMPT_SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

/** Our own soft prompt comes before the system dialog, and is snoozed for 14 days. */
export function shouldShowPushPrompt({ permissionStatus, dismissedAt, hasCommunityActivity, now = Date.now() }) {
  if (permissionStatus !== 'undetermined' || !hasCommunityActivity) return false;
  const dismissed = Number(dismissedAt);
  return !Number.isFinite(dismissed) || dismissed <= 0 || now - dismissed > PUSH_PROMPT_SNOOZE_MS;
}
