import { requestApiV1 } from '../../../services/apiClient';
import {
  normalizeFollowPage,
  normalizeFollowResult,
  normalizeSocialProfile,
  normalizeSocialSettings,
} from './socialNormalizers';

const ignore = () => null;
const id = (value) => encodeURIComponent(value);

export function getSocialProfile(userId) {
  return requestApiV1(`/v1/social/profiles/${id(userId)}`, {}, normalizeSocialProfile);
}

export function getFollowers(userId, cursor = null) {
  return requestApiV1(`/v1/social/profiles/${id(userId)}/followers`, { query: cursor ? { cursor } : undefined }, normalizeFollowPage);
}

export function getFollowing(userId, cursor = null) {
  return requestApiV1(`/v1/social/profiles/${id(userId)}/following`, { query: cursor ? { cursor } : undefined }, normalizeFollowPage);
}

export function followUser(userId) {
  return requestApiV1('/v1/social/follows', { method: 'POST', body: { user_id: userId } }, normalizeFollowResult);
}

export function unfollowUser(userId) {
  return requestApiV1(`/v1/social/follows/${id(userId)}`, { method: 'DELETE' }, ignore);
}

export function getFollowRequests(cursor = null) {
  return requestApiV1('/v1/social/follow-requests', { query: cursor ? { cursor } : undefined }, normalizeFollowPage);
}

export function acceptFollowRequest(userId) {
  return requestApiV1(`/v1/social/follow-requests/${id(userId)}/accept`, { method: 'POST' }, normalizeFollowResult);
}

export function declineFollowRequest(userId) {
  return requestApiV1(`/v1/social/follow-requests/${id(userId)}/decline`, { method: 'POST' }, ignore);
}

export function removeFollower(userId) {
  return requestApiV1(`/v1/social/followers/${id(userId)}`, { method: 'DELETE' }, ignore);
}

export function getSocialSettings() {
  return requestApiV1('/v1/social/me/settings', {}, normalizeSocialSettings);
}

/** Sends only what changes: `isPrivate`, `storyReplies` (S18b), `tagPermission` (S20), `showcaseVisibility`. */
export function updateSocialSettings({ isPrivate, storyReplies, tagPermission, showcaseVisibility } = {}) {
  const body = {
    ...(isPrivate !== undefined ? { is_private: Boolean(isPrivate) } : {}),
    ...(storyReplies !== undefined ? { story_replies: storyReplies } : {}),
    ...(tagPermission !== undefined ? { tag_permission: tagPermission } : {}),
    ...(showcaseVisibility !== undefined ? { showcase_visibility: showcaseVisibility } : {}),
  };
  return requestApiV1('/v1/social/me/settings', { method: 'PATCH', body }, normalizeSocialSettings);
}
