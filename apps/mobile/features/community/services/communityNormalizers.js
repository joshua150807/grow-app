const RELATIONSHIPS = new Set(['none', 'friends', 'outgoing_pending', 'incoming_pending']);

function text(value, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

function nullableText(value) {
  return typeof value === 'string' && value.trim() ? value : null;
}

export class CommunityResponseError extends Error {
  constructor(message = 'Community API returned an invalid response.') {
    super(message);
    this.name = 'CommunityResponseError';
    this.code = 'COMMUNITY_INVALID_RESPONSE';
  }
}

export function normalizeUserSummary(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.username !== 'string') {
    return null;
  }

  return {
    id: raw.id,
    username: raw.username,
    avatarUrl: nullableText(raw.avatar_url),
  };
}

function requireUser(raw) {
  const user = normalizeUserSummary(raw);
  if (!user) throw new CommunityResponseError();
  return user;
}

function normalizeRelationship(value) {
  return RELATIONSHIPS.has(value) ? value : 'none';
}

export function normalizeCommunityState(payload) {
  const community = payload?.community;
  if (!community || typeof community !== 'object') throw new CommunityResponseError();

  return {
    termsAccepted: community.terms_accepted === true,
    termsVersion: nullableText(community.terms_version),
    currentTermsVersion: text(community.current_terms_version),
    suspendedUntil: nullableText(community.suspended_until),
  };
}

/** B8: older backends send no can_message; there only friends can write. */
function canMessageFrom(raw) {
  if (typeof raw.can_message === 'boolean') return raw.can_message;
  return normalizeRelationship(raw.relationship) === 'friends';
}

export function normalizeSearchUsers(payload) {
  if (!Array.isArray(payload?.users)) throw new CommunityResponseError();

  return payload.users
    .map((raw) => {
      const user = normalizeUserSummary(raw);
      if (!user) return null;
      return {
        ...user,
        relationship: normalizeRelationship(raw.relationship),
        friendshipId: nullableText(raw.friendship_id),
        canMessage: canMessageFrom(raw),
      };
    })
    .filter(Boolean);
}

export function normalizeUserProfile(payload) {
  const raw = payload?.user;
  const user = requireUser(raw);

  return {
    ...user,
    bio: text(raw.bio),
    relationship: normalizeRelationship(raw.relationship),
    friendshipId: nullableText(raw.friendship_id),
    blockedByMe: raw.blocked_by_me === true,
    canMessage: canMessageFrom(raw),
    isSelf: raw.is_self === true,
  };
}

export function normalizeFriends(payload) {
  if (!Array.isArray(payload?.friends)) throw new CommunityResponseError();

  return payload.friends
    .map((raw) => {
      const user = normalizeUserSummary(raw);
      return user ? { ...user, friendsSince: nullableText(raw.friends_since) } : null;
    })
    .filter(Boolean);
}

function normalizeRequestList(list) {
  if (!Array.isArray(list)) throw new CommunityResponseError();

  return list
    .map((raw) => {
      const user = normalizeUserSummary(raw?.user);
      if (!user || typeof raw.id !== 'string') return null;
      return { id: raw.id, createdAt: nullableText(raw.created_at), user };
    })
    .filter(Boolean);
}

export function normalizeFriendRequests(payload) {
  return {
    incoming: normalizeRequestList(payload?.incoming),
    outgoing: normalizeRequestList(payload?.outgoing),
  };
}

export function normalizeSentFriendRequest(payload) {
  const raw = payload?.friend_request;
  if (!raw || typeof raw.id !== 'string') throw new CommunityResponseError();

  return {
    id: raw.id,
    status: raw.status === 'accepted' ? 'accepted' : 'pending',
    user: requireUser(raw.user),
  };
}

export function normalizeAcceptedFriend(payload) {
  return requireUser(payload?.friend);
}

export function normalizeBlocks(payload) {
  if (!Array.isArray(payload?.blocks)) throw new CommunityResponseError();

  return payload.blocks
    .map((raw) => {
      const user = normalizeUserSummary(raw?.user);
      return user ? { user, createdAt: nullableText(raw.created_at) } : null;
    })
    .filter(Boolean);
}
