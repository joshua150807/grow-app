const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const mobileRoot = path.resolve(__dirname, '..');
const easConfig = JSON.parse(fs.readFileSync(path.join(mobileRoot, 'eas.json'), 'utf8'));
const appConfig = JSON.parse(fs.readFileSync(path.join(mobileRoot, 'app.json'), 'utf8'));

test('beta builds use the production EAS environment without duplicating public values', () => {
  const beta = easConfig.build?.beta;

  assert.ok(beta, 'build.beta must exist');
  assert.equal(beta.environment, 'production');
  assert.equal(beta.channel, 'beta');
  assert.equal(beta.autoIncrement, true);
  assert.equal(easConfig.cli?.appVersionSource, 'remote');
  assert.deepEqual(appConfig.expo?.runtimeVersion, { policy: 'appVersion' });
  assert.equal(Object.hasOwn(beta.env ?? {}, 'EXPO_PUBLIC_API_URL'), false);
  assert.equal(Object.hasOwn(beta.env ?? {}, 'EXPO_PUBLIC_PROFILE_API_V1_ENABLED'), false);
});

test('community test builds point at the separate test API', () => {
  const profile = easConfig.build?.['community-testflight'];

  assert.ok(profile, 'build.community-testflight must exist');
  assert.equal(profile.channel, 'community-testflight');
  assert.equal(profile.env?.EXPO_PUBLIC_API_URL, 'https://grow-api-community-test.up.railway.app');
  assert.notEqual(profile.env?.EXPO_PUBLIC_API_URL, easConfig.build?.['internal-testflight']?.env?.EXPO_PUBLIC_API_URL);
});

test('no build profile carries feature flags anymore: every feature is on in every build', () => {
  for (const [name, profile] of Object.entries(easConfig.build ?? {})) {
    for (const key of Object.keys(profile.env ?? {})) {
      assert.ok(!(key.startsWith('EXPO_PUBLIC_') && key.endsWith('_ENABLED')), `${name} still sets ${key}`);
    }
  }
});
