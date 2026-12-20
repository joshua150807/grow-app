const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const { loadModule } = require('../community/testUtils/loadModule.cjs');

const normalizers = loadModule(path.resolve(__dirname, './services/socialNormalizers.js'));
const followState = loadModule(path.resolve(__dirname, './utils/followState.js'));
const read = (relative) => fs.readFileSync(path.resolve(__dirname, relative), 'utf8');

function loadAvailability({ stored = null } = {}) {
  const storage = new Map(stored === null ? [] : [['grow.social.available.v1', stored]]);
  const asyncStorage = {
    getItem: async (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: async (key, value) => { storage.set(key, value); },
  };
  const module = loadModule(path.resolve(__dirname, './socialAvailability.js'), {
    react: { useEffect: () => {}, useState: (value) => [value, () => {}] },
    '@react-native-async-storage/async-storage': { __esModule: true, default: asyncStorage },
    './services/socialApi': { getSocialSettings: async () => ({ isPrivate: true }) },
  });
  return { module, storage };
}

test('normalizes a social profile defensively', () => {
  const profile = normalizers.normalizeSocialProfile({
    profile: {
      id: 'u1', username: 'bravo', avatar_url: '', bio: null, is_self: false, is_private: true,
      blocked_by_me: false, follow_status: 'weird', follows_you: true, requested_you: false,
      friendship: 'friends', can_view_content: false, counts: { posts: 2, followers: -1, following: '7' },
    },
  });
  assert.deepEqual(profile, {
    id: 'u1', username: 'bravo', avatarUrl: null, bio: '', isSelf: false, isPrivate: true, blockedByMe: false,
    followStatus: 'none', followsYou: true, requestedYou: false, friendship: 'friends', canViewContent: false,
    counts: { posts: 2, followers: 0, following: 7 },
  });
  assert.throws(() => normalizers.normalizeSocialProfile({}), /invalid response/);
});

test('normalizes follow pages, results and settings', () => {
  const page = normalizers.normalizeFollowPage({
    users: [
      { id: 'a', username: 'anna', avatar_url: 'https://x', follow_status: null, followed_at: '2026-12-07' },
      { id: 'b', username: 'ben', follow_status: 'accepted' },
      { id: 3, username: 'broken' },
    ],
    next_cursor: 'abc',
  });
  assert.equal(page.users.length, 2);
  assert.equal(page.users[0].followStatus, null);
  assert.equal(page.users[1].followStatus, 'accepted');
  assert.equal(page.nextCursor, 'abc');
  assert.deepEqual(normalizers.normalizeFollowResult({ follow: { user_id: 'b', status: 'accepted' } }), { userId: 'b', status: 'accepted' });
  assert.deepEqual(normalizers.normalizeSocialSettings({ settings: { is_private: false, accepted_requests: 3 } }), { isPrivate: false, acceptedRequests: 3, storyReplies: 'everyone', tagPermission: 'everyone', showcaseVisibility: 'everyone' });
  assert.equal(normalizers.normalizeSocialSettings({ settings: { is_private: true, showcase_visibility: 'followers' } }).showcaseVisibility, 'followers');
  assert.equal(normalizers.normalizeSocialSettings({ settings: { is_private: true, showcase_visibility: 'weird' } }).showcaseVisibility, 'everyone');
  assert.equal(normalizers.normalizeSocialSettings({ settings: { is_private: true, story_replies: 'following' } }).storyReplies, 'following');
  assert.equal(normalizers.normalizeSocialSettings({ settings: { is_private: true, story_replies: 'off' } }).storyReplies, 'off');
  assert.equal(normalizers.normalizeSocialSettings({ settings: { is_private: true, story_replies: 'weird' } }).storyReplies, 'everyone');
  assert.throws(() => normalizers.normalizeSocialSettings({ settings: { is_private: 'no' } }));
});

test('follow button labels and optimistic counts', () => {
  assert.equal(followState.getFollowAction('none').label, 'Folgen');
  assert.equal(followState.getFollowAction('none', { followsYou: true }).label, 'Zurückfolgen');
  assert.equal(followState.getFollowAction('pending').label, 'Angefragt');
  assert.equal(followState.getFollowAction('accepted').label, 'Gefolgt');
  assert.equal(followState.getFollowAction('accepted').key, 'unfollow');

  const base = { isSelf: false, isPrivate: true, blockedByMe: false, followStatus: 'none', canViewContent: false, counts: { posts: 0, followers: 4, following: 1 } };
  const pending = followState.applyFollowResult(base, 'none', 'pending');
  assert.equal(pending.counts.followers, 4);
  assert.equal(pending.canViewContent, false);
  const accepted = followState.applyFollowResult(base, 'none', 'accepted');
  assert.equal(accepted.counts.followers, 5);
  assert.equal(accepted.canViewContent, true);
  const unfollowed = followState.applyFollowResult(accepted, 'accepted', 'none');
  assert.equal(unfollowed.counts.followers, 4);
  assert.equal(unfollowed.canViewContent, false);
  assert.equal(followState.applyFollowResult({ ...base, isPrivate: false }, 'none', 'none').canViewContent, true);
});

test('unfollow asks only for accepted follows, with a private-profile hint', () => {
  assert.equal(followState.getUnfollowConfirmation('pending', { username: 'x', isPrivate: true }), null);
  assert.match(followState.getUnfollowConfirmation('accepted', { username: 'x', isPrivate: true }), /erneut anfragen/);
  assert.match(followState.getUnfollowConfirmation('accepted', { username: 'x', isPrivate: false }), /nicht mehr/);
});

test('formats counts in German', () => {
  assert.equal(followState.formatCount(999), '999');
  assert.equal(followState.formatCount(12_345), '12,3 Tsd.');
  assert.equal(followState.formatCount(2_500_000), '2,5 Mio.');
  assert.equal(followState.formatCount(-3), '0');
});

test('availability: 404 NOT_FOUND switches the social profile off, other errors keep the state', async () => {
  const { module, storage } = loadAvailability();
  assert.equal(module.getSocialAvailability(), null);
  assert.equal(await module.refreshSocialAvailability({ request: async () => ({}) }), true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(storage.get('grow.social.available.v1'), '1');

  const network = Object.assign(new Error('x'), { code: 'API_NETWORK_ERROR' });
  assert.equal(await module.refreshSocialAvailability({ request: async () => { throw network; } }), true);

  const off = Object.assign(new Error('x'), { status: 404, code: 'NOT_FOUND' });
  assert.equal(await module.refreshSocialAvailability({ request: async () => { throw off; } }), false);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(storage.get('grow.social.available.v1'), '0');

  const other404 = Object.assign(new Error('x'), { status: 404, code: 'USER_NOT_FOUND' });
  assert.equal(module.isSocialUnavailableError(other404), false);
});

test('availability: concurrent refreshes share one request', async () => {
  const { module } = loadAvailability();
  let calls = 0;
  const request = async () => { calls += 1; };
  await Promise.all([module.refreshSocialAvailability({ request }), module.refreshSocialAvailability({ request })]);
  assert.equal(calls, 1);
});

test('profile tab keeps the classic canvas unless the API has Social switched on', () => {
  const screen = read('../profile/screens/ProfileScreen.jsx');
  assert.match(screen, /const socialAvailable = useSocialAvailability\(\) === true;/);
  assert.match(screen, /\{socialAvailable \? \(\s*<MyProfileSocialView/);
  assert.match(screen, /\) : \(\s*<ProfilePremiumCanvas/);
  const view = read('./screens/MyProfileSocialView.jsx');
  assert.match(view, /label="Statistiken"/);
  assert.match(view, /pathname: '\/social\/follows\/\[userId\]'/);
});

test('no build flag: availability comes from the API, settings show privacy only when available', () => {
  assert.doesNotMatch(read('./socialAvailability.js'), /process\.env/);
  const settings = read('../profile/screens/ProfileSettingsScreen.jsx');
  assert.match(settings, /\{socialAvailable \? \(/);
  assert.match(settings, /<PrivacySettingsCard cardStyle=\{styles\.card\} \/>/);
  assert.match(read('../../app/(tabs)/_layout.jsx'), /if \(currentUserId\) void refreshSocialAvailability\(\);/);
});

test('routes exist and every new or touched screen is valid JSX', () => {
  assert.match(read('../../app/social/follows/[userId].jsx'), /FollowListScreen/);
  assert.match(read('../../app/social/requests.jsx'), /FollowRequestsScreen/);
  for (const relative of [
    './components/SocialProfileHeader.jsx',
    './components/ProfileContentPlaceholder.jsx',
    './components/PrivacySettingsCard.jsx',
    './screens/MyProfileSocialView.jsx',
    './screens/FollowListScreen.jsx',
    './screens/FollowRequestsScreen.jsx',
    './hooks/useFollowActions.js',
    '../community/screens/UserProfileScreen.jsx',
    '../profile/screens/ProfileScreen.jsx',
    '../profile/screens/ProfileSettingsScreen.jsx',
    '../../app/(tabs)/_layout.jsx',
  ]) {
    assert.doesNotThrow(() => transformFileSync(path.resolve(__dirname, relative), {
      babelrc: false,
      configFile: false,
      plugins: [require.resolve('@babel/plugin-syntax-jsx')],
    }), relative);
  }
});
