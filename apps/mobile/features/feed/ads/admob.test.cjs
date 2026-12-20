const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../../../test-utils/loadModule.cjs');

function loadAdMob(adsModule = {}) {
  return loadModule(path.join(__dirname, 'admob.js'), {
    'react-native': { Platform: { OS: 'ios' } },
    'react-native-google-mobile-ads': adsModule,
    'expo-tracking-transparency': {},
    '../../../lib/logger': { logger: { warn() {}, info() {} } },
  });
}

const testIds = { NATIVE: 'test-native', NATIVE_VIDEO: 'test-native-video' };

test('production builds use the configured unit id per platform', () => {
  const { getNativeAdUnitId } = loadAdMob();
  const ids = { iosUnitId: 'ca-app-pub-123/456', androidUnitId: 'ca-app-pub-123/789', testIds };
  assert.equal(getNativeAdUnitId({ ...ids, platform: 'ios', dev: false }), 'ca-app-pub-123/456');
  assert.equal(getNativeAdUnitId({ ...ids, platform: 'android', dev: false }), 'ca-app-pub-123/789');
});

test('dev builds, missing or malformed ids fall back to Google test ads', () => {
  const { getNativeAdUnitId } = loadAdMob();
  assert.equal(getNativeAdUnitId({ platform: 'ios', dev: true, iosUnitId: 'ca-app-pub-123/456', testIds }), 'test-native-video');
  assert.equal(getNativeAdUnitId({ platform: 'ios', dev: false, iosUnitId: '', testIds }), 'test-native-video');
  assert.equal(getNativeAdUnitId({ platform: 'ios', dev: false, iosUnitId: 'ca-app-pub-123~456', testIds }), 'test-native-video');
  assert.equal(getNativeAdUnitId({ platform: 'ios', dev: false, iosUnitId: undefined, testIds: undefined }), null);
});

test('old builds without the native module: no AdMob, nothing loads', async () => {
  const admob = loadAdMob({});
  assert.equal(admob.isAdMobAvailable(), false);
  assert.equal(await admob.initializeAdMob(), false);
  assert.equal(await admob.loadNativeAd(), null);
  assert.equal(admob.getAdMobViews(), null);
  assert.equal(await admob.showAdPrivacyOptions(), false);
});
