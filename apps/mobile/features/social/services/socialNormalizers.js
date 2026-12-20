const FOLLOW_STATUSES = new Set(['none', 'pending', 'accepted']);
const FRIENDSHIPS = new Set(['none', 'friends', 'outgoing_pending', 'incoming_pending']);

export class SocialResponseError extends Error {
  constructor(message = 'Social API returned an invalid response.') {
    super(message);
    this.name = 'SocialResponseError';
    this.code = 'SOCIAL_INVALID_RESPONSE';
  }
}

function nullableText(value) {
  return typeof value === 'string' && value.trim() ? value : null;
}

function count(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

function followStatus(value, fallback = 'none') {
  return FOLLOW_STATUSES.has(value) ? value : fallback;
}

export function normalizeSocialProfile(payload) {
  const raw = payload?.profile;
  if (!raw || typeof raw.id !== 'string' || typeof raw.username !== 'string') throw new SocialResponseError();

  return {
    id: raw.id,
    username: raw.username,
    avatarUrl: nullableText(raw.avatar_url),
    bio: typeof raw.bio === 'string' ? raw.bio : '',
    isSelf: raw.is_self === true,
    isPrivate: raw.is_private !== false,
    blockedByMe: raw.blocked_by_me === true,
    followStatus: followStatus(raw.follow_status),
    followsYou: raw.follows_you === true,
    requestedYou: raw.requested_you === true,
    friendship: FRIENDSHIPS.has(raw.friendship) ? raw.friendship : 'none',
    canViewContent: raw.can_view_content === true,
    counts: {
      posts: count(raw.counts?.posts),
      followers: count(raw.counts?.followers),
      following: count(raw.counts?.following),
    },
  };
}

export function normalizeFollowPage(payload) {
  if (!Array.isArray(payload?.users)) throw new SocialResponseError();

  return {
    users: payload.users
      .filter((raw) => raw && typeof raw.id === 'string' && typeof raw.username === 'string')
      .map((raw) => ({
        id: raw.id,
        username: raw.username,
        avatarUrl: nullableText(raw.avatar_url),
        // null = the viewer themself (no follow button).
        followStatus: raw.follow_status === null ? null : followStatus(raw.follow_status),
        followedAt: nullableText(raw.followed_at),
      })),
    nextCursor: nullableText(payload.next_cursor),
  };
}

export function normalizeFollowResult(payload) {
  const raw = payload?.follow;
  if (!raw || typeof raw.user_id !== 'string') throw new SocialResponseError();
  return { userId: raw.user_id, status: followStatus(raw.status, 'pending') };
}

/** Who may answer your stories (S18b). */
export const TAG_PERMISSIONS = ['everyone', 'following', 'off'];
export const STORY_REPLY_SETTINGS = ['everyone', 'following', 'off'];
/** Profil-Redesign: who sees the profile cards (goal, achievements, top 5). */
export const SHOWCASE_VISIBILITIES = ['everyone', 'followers'];

export function normalizeSocialSettings(payload) {
  const raw = payload?.settings;
  if (!raw || typeof raw.is_private !== 'boolean') throw new SocialResponseError();
  return {
    isPrivate: raw.is_private,
    acceptedRequests: count(raw.accepted_requests),
    // S18b: older APIs do not send it; "everyone" is also the server default.
    storyReplies: STORY_REPLY_SETTINGS.includes(raw.story_replies) ? raw.story_replies : 'everyone',
    // S20: who may tag or mention me; older APIs do not send it.
    tagPermission: TAG_PERMISSIONS.includes(raw.tag_permission) ? raw.tag_permission : 'everyone',
    // Profil-Redesign; older APIs do not send it.
    showcaseVisibility: SHOWCASE_VISIBILITIES.includes(raw.showcase_visibility) ? raw.showcase_visibility : 'everyone',
  };
}
