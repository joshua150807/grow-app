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

test('community test builds point at the separate test API with the community flag', () => {
  const profile = easConfig.build?.['community-testflight'];

  assert.ok(profile, 'build.community-testflight must exist');
  assert.equal(profile.channel, 'community-testflight');
  assert.equal(profile.env?.EXPO_PUBLIC_COMMUNITY_ENABLED, 'true');
  assert.equal(profile.env?.EXPO_PUBLIC_API_URL, 'https://grow-api-community-test.up.railway.app');
  assert.notEqual(profile.env?.EXPO_PUBLIC_API_URL, easConfig.build?.['internal-testflight']?.env?.EXPO_PUBLIC_API_URL);
  for (const name of ['beta', 'production', 'internal-testflight', 'preview']) {
    assert.equal(easConfig.build?.[name]?.env?.EXPO_PUBLIC_COMMUNITY_ENABLED, undefined, `${name} must not enable community`);
  }
});

test('community test builds include every feature flag of the training V2 build', () => {
  const community = easConfig.build?.['community-testflight'];
  const training = easConfig.build?.['training-v2-internal'];

  assert.ok(training, 'build.training-v2-internal must exist');
  assert.equal(community.environment, training.environment);
  for (const [key, value] of Object.entries(training.env ?? {})) {
    if (key.startsWith('EXPO_PUBLIC_') && key.endsWith('_ENABLED')) {
      assert.equal(community.env?.[key], value, `${key} must match the training V2 build`);
    }
  }
});
