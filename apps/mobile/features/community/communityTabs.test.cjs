const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('./testUtils/loadModule.cjs');

const tabsLayout = fs.readFileSync(path.resolve(__dirname, '../../app/(tabs)/_layout.jsx'), 'utf8');
const communityLayout = fs.readFileSync(path.resolve(__dirname, '../../app/(tabs)/community/_layout.jsx'), 'utf8');
const userRoute = fs.readFileSync(path.resolve(__dirname, '../../app/user/[userId].jsx'), 'utf8');
const chatRoute = fs.readFileSync(path.resolve(__dirname, '../../app/chat/[conversationId].jsx'), 'utf8');
const videoRoute = fs.readFileSync(path.resolve(__dirname, '../../app/video/[videoId].jsx'), 'utf8');
const groupSettingsRoute = fs.readFileSync(path.resolve(__dirname, '../../app/group-settings/[conversationId].jsx'), 'utf8');
const adminReportsRoute = fs.readFileSync(path.resolve(__dirname, '../../app/(admin)/admin-reports.jsx'), 'utf8');
const adminDashboard = fs.readFileSync(path.resolve(__dirname, '../admin/screens/AdminDashboardScreen.jsx'), 'utf8');

function screenBlock(name) {
  const start = tabsLayout.indexOf(`name="${name}"`);
  assert.notEqual(start, -1, `Tabs.Screen ${name} missing`);
  return tabsLayout.slice(start, tabsLayout.indexOf('/>', tabsLayout.indexOf('}}', start)) + 2);
}

test('community takes the feedback slot only when the flag is on', () => {
  assert.match(tabsLayout, /const COMMUNITY_ENABLED = isCommunityEnabled\(\);/);
  assert.match(screenBlock('feedback'), /options=\{COMMUNITY_ENABLED \? \{ href: null \} :/);
  assert.match(screenBlock('community'), /\} : \{ href: null \}\}/);

  const feedbackIndex = tabsLayout.indexOf('name="feedback"');
  const communityIndex = tabsLayout.indexOf('name="community"');
  const feedIndex = tabsLayout.indexOf('name="index"');
  assert.ok(feedbackIndex < communityIndex && communityIndex < feedIndex, 'community must sit in the feedback slot');
});

test('keeps four visible tabs in both states', () => {
  const alwaysVisible = ['index', 'tools', 'profile'];
  for (const name of alwaysVisible) {
    assert.doesNotMatch(screenBlock(name), /href: null/);
  }
  assert.match(screenBlock('mentor'), /href: null/);
  assert.match(screenBlock('saved-feed'), /href: null/);
});

test('community routes redirect away when the flag is off', () => {
  assert.match(communityLayout, /if \(!isCommunityEnabled\(\)\) \{\s*return <Redirect href="\/" \/>;/);
  assert.match(userRoute, /if \(!isCommunityEnabled\(\)\) \{\s*return <Redirect href="\/" \/>;/);
  assert.match(chatRoute, /if \(!isCommunityEnabled\(\)\) \{\s*return <Redirect href="\/" \/>;/);
  assert.match(videoRoute, /if \(!isCommunityEnabled\(\)\) \{\s*return <Redirect href="\/" \/>;/);
  assert.match(groupSettingsRoute, /if \(!isCommunityEnabled\(\)\) \{\s*return <Redirect href="\/" \/>;/);
  assert.match(adminReportsRoute, /if \(!isCommunityEnabled\(\)\) \{\s*return <Redirect href="\/" \/>;/);
});

test('admin reports are admin-protected and only shown on the dashboard with the flag', () => {
  assert.match(adminReportsRoute, /<AdminProtectedRoute>\s*<AdminReportsScreen \/>\s*<\/AdminProtectedRoute>/);
  assert.match(adminDashboard, /\{COMMUNITY_ENABLED \? \(\s*<AdminStatCard\s+icon="flag-outline"/);
});

test('only runs the inbox subscription when community is enabled', () => {
  assert.match(tabsLayout, /useCommunityInbox\(\{ enabled: COMMUNITY_ENABLED, userId: currentUserId \}\);/);
  assert.match(tabsLayout, /useCommunityPush\(\{ enabled: COMMUNITY_ENABLED, userId: currentUserId \}\);/);
  assert.match(screenBlock('community'), /badge=\{communityUnread > 0\}/);
});

test('reads the flag from EXPO_PUBLIC_COMMUNITY_ENABLED', () => {
  const previous = process.env.EXPO_PUBLIC_COMMUNITY_ENABLED;
  try {
    process.env.EXPO_PUBLIC_COMMUNITY_ENABLED = 'true';
    assert.equal(loadModule(path.resolve(__dirname, './communityFlags.js')).isCommunityEnabled(), true);
    process.env.EXPO_PUBLIC_COMMUNITY_ENABLED = '1';
    assert.equal(loadModule(path.resolve(__dirname, './communityFlags.js')).isCommunityEnabled(), false);
    delete process.env.EXPO_PUBLIC_COMMUNITY_ENABLED;
    assert.equal(loadModule(path.resolve(__dirname, './communityFlags.js')).isCommunityEnabled(), false);
  } finally {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_COMMUNITY_ENABLED;
    else process.env.EXPO_PUBLIC_COMMUNITY_ENABLED = previous;
  }
});
