import { requestApiV1 } from '../../../services/apiClient';
import {
  normalizeAcceptedFriend,
  normalizeBlocks,
  normalizeCommunityState,
  normalizeFriendRequests,
  normalizeFriends,
  normalizeSearchUsers,
  normalizeSentFriendRequest,
  normalizeUserProfile,
} from './communityNormalizers';

export const COMMUNITY_TERMS_VERSION = '2026-12-v1';

const ignore = () => null;

export function getCommunityState() {
  return requestApiV1('/v1/community/me', {}, normalizeCommunityState);
}

export function acceptCommunityTerms(version = COMMUNITY_TERMS_VERSION) {
  return requestApiV1('/v1/community/terms', { method: 'POST', body: { version } }, normalizeCommunityState);
}

export function searchUsers(query, { signal } = {}) {
  return requestApiV1('/v1/users/search', { query: { q: query }, signal }, normalizeSearchUsers);
}

export function getCommunityUser(userId) {
  return requestApiV1(`/v1/users/${encodeURIComponent(userId)}`, {}, normalizeUserProfile);
}

export function getFriends() {
  return requestApiV1('/v1/friends', {}, normalizeFriends);
}

export function getFriendRequests() {
  return requestApiV1('/v1/friend-requests', {}, normalizeFriendRequests);
}

export function sendFriendRequest({ userId, username } = {}) {
  const body = userId ? { user_id: userId } : { username };
  return requestApiV1('/v1/friend-requests', { method: 'POST', body }, normalizeSentFriendRequest);
}

export function acceptFriendRequest(requestId) {
  return requestApiV1(`/v1/friend-requests/${encodeURIComponent(requestId)}/accept`, { method: 'POST' }, normalizeAcceptedFriend);
}

export function declineFriendRequest(requestId) {
  return requestApiV1(`/v1/friend-requests/${encodeURIComponent(requestId)}/decline`, { method: 'POST' }, ignore);
}

export function cancelFriendRequest(requestId) {
  return requestApiV1(`/v1/friend-requests/${encodeURIComponent(requestId)}`, { method: 'DELETE' }, ignore);
}

export function removeFriend(userId) {
  return requestApiV1(`/v1/friends/${encodeURIComponent(userId)}`, { method: 'DELETE' }, ignore);
}

export function getBlockedUsers() {
  return requestApiV1('/v1/blocks', {}, normalizeBlocks);
}

export function blockUser(userId) {
  return requestApiV1('/v1/blocks', { method: 'POST', body: { user_id: userId } }, ignore);
}

export function unblockUser(userId) {
  return requestApiV1(`/v1/blocks/${encodeURIComponent(userId)}`, { method: 'DELETE' }, ignore);
}
