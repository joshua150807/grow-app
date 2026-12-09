const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const guidelines = loadModule(path.resolve(__dirname, './communityGuidelines.js'));
const support = loadModule(path.resolve(__dirname, '../../../constants/support.js'));
const read = (relative) => fs.readFileSync(path.resolve(__dirname, relative), 'utf8');

test('guidelines keep zero tolerance, reporting and blocking (App Store 1.2)', () => {
  assert.equal(guidelines.COMMUNITY_RULES.length, 5);
  assert.match(guidelines.COMMUNITY_ZERO_TOLERANCE, /Null Toleranz/);
  assert.ok(guidelines.COMMUNITY_RULES.some((rule) => /blockieren/.test(rule) && /melden/.test(rule)));
});

test('consent gate and read-only screen render the same shared rules', () => {
  const list = read('../components/CommunityRulesList.jsx');
  assert.match(list, /from '\.\.\/data\/communityGuidelines'/);
  assert.match(read('../components/CommunityTermsGate.jsx'), /<CommunityRulesList \/>/);
  assert.match(read('../screens/CommunityGuidelinesScreen.jsx'), /<CommunityRulesList \/>/);
  assert.doesNotMatch(read('../components/CommunityTermsGate.jsx'), /const RULES/);
});

test('guidelines route exists and is one tap from the community home (via Menschen)', () => {
  assert.match(read('../../../app/community-guidelines.jsx'), /CommunityGuidelinesScreen/);
  assert.match(read('../screens/CommunityHomeScreen.jsx'), /router\.push\('\/community\/people'\)/);
  assert.match(read('../screens/PeopleScreen.jsx'), /router\.push\('\/community-guidelines'\)/);
});

test('support address is shared and builds an encoded mailto link', () => {
  assert.equal(support.SUPPORT_EMAIL, 'joingrowapp@gmail.com');
  assert.equal(support.buildSupportMailto('Grow Community'), 'mailto:joingrowapp@gmail.com?subject=Grow%20Community');
  assert.match(read('../components/ReportSheet.jsx'), /SUPPORT_EMAIL/);
  for (const legal of ['../../legal/screens/PrivacyScreen.jsx', '../../legal/screens/ImprintScreen.jsx']) {
    assert.match(read(legal), /SUPPORT_EMAIL/);
    assert.doesNotMatch(read(legal), /d\.vilz2004/);
  }
});

test('touched screens are valid JSX', () => {
  const { transformFileSync } = require('@babel/core');
  for (const relative of [
    '../components/CommunityRulesList.jsx',
    '../components/CommunityTermsGate.jsx',
    '../components/ReportSheet.jsx',
    '../screens/CommunityGuidelinesScreen.jsx',
    '../screens/CommunityHomeScreen.jsx',
    '../../legal/screens/PrivacyScreen.jsx',
    '../../legal/screens/ImprintScreen.jsx',
    '../../profile/screens/ProfileSettingsScreen.jsx',
  ]) {
    assert.doesNotThrow(() => transformFileSync(path.resolve(__dirname, relative), {
      babelrc: false,
      configFile: false,
      plugins: [require.resolve('@babel/plugin-syntax-jsx')],
    }), relative);
  }
});
