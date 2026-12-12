const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const normalizers = loadModule(path.resolve(__dirname, './communityNormalizers.js'));
const userId = '22222222-2222-4222-8222-222222222222';

test('normalizes community state', () => {
  assert.deepEqual(normalizers.normalizeCommunityState({
    community: { terms_accepted: true, terms_version: '2026-12-v1', current_terms_version: '2026-12-v1', suspended_until: null },
  }), { termsAccepted: true, termsVersion: '2026-12-v1', currentTermsVersion: '2026-12-v1', suspendedUntil: null });
  assert.throws(() => normalizers.normalizeCommunityState({}), (error) => error.code === 'COMMUNITY_INVALID_RESPONSE');
});

test('normalizes search users, drops broken rows and unknown relationships', () => {
  const users = normalizers.normalizeSearchUsers({
    users: [
      { id: userId, username: 'bravo', avatar_url: 'https://x/a.png', relationship: 'incoming_pending', friendship_id: 'f1' },
      { id: 'u2', username: 'charlie', avatar_url: '', relationship: 'hacked', can_message: true },
      { id: 3, username: 'broken' },
    ],
  });
  assert.deepEqual(users, [
    { id: userId, username: 'bravo', avatarUrl: 'https://x/a.png', relationship: 'incoming_pending', friendshipId: 'f1', canMessage: false, mutualFriendCount: 0 },
    { id: 'u2', username: 'charlie', avatarUrl: null, relationship: 'none', friendshipId: null, canMessage: true, mutualFriendCount: 0 },
  ]);
  assert.throws(() => normalizers.normalizeSearchUsers({}));
});

test('normalizes a user profile', () => {
  const profile = normalizers.normalizeUserProfile({
    user: { id: userId, username: 'bravo', avatar_url: null, bio: 'Hi', relationship: 'friends', friendship_id: 'f1', blocked_by_me: true, is_self: false },
  });
  assert.equal(profile.blockedByMe, true);
  assert.equal(profile.relationship, 'friends');
  assert.equal(profile.bio, 'Hi');
  // B8: without can_message (older backend) only friends can be messaged.
  assert.equal(profile.canMessage, true);
  assert.equal(normalizers.normalizeUserProfile({ user: { id: userId, username: 'x', relationship: 'none', can_message: false } }).canMessage, false);
  assert.throws(() => normalizers.normalizeUserProfile({ user: { id: userId } }));
});

test('normalizes friends, requests, blocks and send results', () => {
  assert.deepEqual(normalizers.normalizeFriends({ friends: [{ id: userId, username: 'bravo', friends_since: 't' }] }), [
    { id: userId, username: 'bravo', avatarUrl: null, friendsSince: 't' },
  ]);

  const requests = normalizers.normalizeFriendRequests({
    incoming: [{ id: 'r1', created_at: 't1', user: { id: userId, username: 'bravo' } }, { id: 'r2', user: null }],
    outgoing: [],
  });
  assert.equal(requests.incoming.length, 1);
  assert.equal(requests.incoming[0].user.username, 'bravo');
  assert.throws(() => normalizers.normalizeFriendRequests({ incoming: [] }));

  assert.deepEqual(normalizers.normalizeSentFriendRequest({
    friend_request: { id: 'r1', status: 'accepted', user: { id: userId, username: 'bravo' } },
  }).status, 'accepted');

  assert.equal(normalizers.normalizeBlocks({ blocks: [{ user: { id: userId, username: 'bravo' }, created_at: 't' }] })[0].user.id, userId);
  assert.equal(normalizers.normalizeAcceptedFriend({ friend: { id: userId, username: 'bravo' } }).id, userId);
});

test('normalizes people suggestions and mutual friends (B9)', () => {
  const suggestions = normalizers.normalizePeopleSuggestions({
    suggestions: [
      { user: { id: userId, username: 'anna', avatar_url: null }, reason: 'mutual_friends', mutual_count: 2, is_private: true },
      { user: { id: 'u2', username: 'ben' }, reason: 'hacked', mutual_count: -1 },
      { user: { id: 3 }, reason: 'nearby' },
    ],
  });
  assert.deepEqual(suggestions, [
    { user: { id: userId, username: 'anna', avatarUrl: null }, reason: 'mutual_friends', mutualCount: 2, isPrivate: true },
    { user: { id: 'u2', username: 'ben', avatarUrl: null }, reason: 'new_people', mutualCount: 0, isPrivate: false },
  ]);
  assert.throws(() => normalizers.normalizePeopleSuggestions({}), (error) => error.code === 'COMMUNITY_INVALID_RESPONSE');

  assert.deepEqual(normalizers.normalizeMutualFriends({ count: 5, users: [{ id: 'u2', username: 'ben' }] }), {
    count: 5,
    users: [{ id: 'u2', username: 'ben', avatarUrl: null }],
  });

  const profile = normalizers.normalizeUserProfile({
    user: { id: userId, username: 'anna', mutual_friends: { count: 3, preview: ['ben', 'cleo'] } },
  });
  assert.deepEqual(profile.mutualFriends, { count: 3, preview: ['ben', 'cleo'] });
  // Older backend: no mutual data at all.
  assert.deepEqual(normalizers.normalizeUserProfile({ user: { id: userId, username: 'anna' } }).mutualFriends, { count: 0, preview: [] });
  assert.equal(normalizers.normalizeSearchUsers({ users: [{ id: userId, username: 'anna', mutual_friend_count: 4 }] })[0].mutualFriendCount, 4);
});
