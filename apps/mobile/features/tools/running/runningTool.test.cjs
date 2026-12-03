const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function loadModule(relativePath, mocks = {}) {
  const filename = path.resolve(__dirname, relativePath);
  const code = transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    plugins: [transformModulesCommonJs],
  }).code;
  const module = { exports: {} };
  const localRequire = (request) => (
    Object.prototype.hasOwnProperty.call(mocks, request) ? mocks[request] : require(request)
  );
  new Function('require', 'module', 'exports', '__filename', '__dirname', code)(
    localRequire, module, module.exports, filename, path.dirname(filename)
  );
  return module.exports;
}

const format = loadModule('./utils/runFormat.js');
const errors = loadModule('./utils/runErrors.js');
const trackerApps = loadModule('./data/trackerApps.js');

test('formats distance, duration and pace in German style', () => {
  assert.equal(format.formatDistanceKm(6043.2), '6,04 km');
  assert.equal(format.formatDistanceKm(123456), '123,5 km');
  assert.equal(format.formatDistanceKm(null), '–');
  assert.equal(format.formatDistanceKm(0), '–');
  assert.equal(format.formatDuration(1805), '30:05');
  assert.equal(format.formatDuration(3723), '1:02:03');
  assert.equal(format.formatDuration(null), '0:00');
  assert.equal(format.formatPace(299.6), '5:00 /km');
  assert.equal(format.formatPace(null), '–');
});

test('formats run dates relative to today', () => {
  const now = new Date(2026, 11, 3, 18, 0);
  assert.equal(format.formatRunDate(new Date(2026, 11, 3, 7, 5).toISOString(), now), 'Heute, 07:05');
  assert.equal(format.formatRunDate(new Date(2026, 11, 2, 19, 30).toISOString(), now), 'Gestern, 19:30');
  assert.equal(format.formatRunDate(new Date(2026, 11, 1, 6, 0).toISOString(), now), 'Di. 1. Dez., 06:00');
  assert.equal(format.formatRunDate(new Date(2025, 2, 9, 6, 0).toISOString(), now), 'So. 9. März 2025, 06:00');
  assert.equal(format.formatRunDate('nope', now), '');
});

test('week starts on Monday and summary counts only this week', () => {
  const thursday = new Date(2026, 11, 3, 12, 0);
  assert.equal(format.startOfLocalWeek(thursday).getDate(), 30);
  const sunday = new Date(2026, 11, 6, 23, 0);
  assert.equal(format.startOfLocalWeek(sunday).getDate(), 30);
  const runs = [
    { startedAt: new Date(2026, 11, 1, 7).toISOString(), distanceMeters: 5000, durationSeconds: 1500 },
    { startedAt: new Date(2026, 11, 3, 7).toISOString(), distanceMeters: null, durationSeconds: 1200 },
    { startedAt: new Date(2026, 10, 29, 7).toISOString(), distanceMeters: 10000, durationSeconds: 3000 },
  ];
  assert.deepEqual(format.summarizeWeek(runs, thursday), { count: 2, distanceMeters: 5000, durationSeconds: 2700 });
  assert.deepEqual(format.summarizeWeek(null, thursday), { count: 0, distanceMeters: 0, durationSeconds: 0 });
});

test('maps errors to user-facing German messages', () => {
  assert.match(errors.runErrorMessage({ code: 'HEALTH_UNAVAILABLE' }, 'Apple Health'), /Apple Health ist auf diesem Gerät nicht verfügbar/);
  assert.match(errors.runErrorMessage({ code: 'HEALTH_UPDATE_REQUIRED' }), /aktualisiert/);
  assert.match(errors.runErrorMessage({ code: 'RUNS_REQUEST_TIMEOUT' }), /Server/);
  assert.match(errors.runErrorMessage({ code: 'PROFILE_API_SESSION_MISSING' }), /Anmeldung/);
  assert.match(errors.runErrorMessage({ status: 429 }), /Zu viele/);
  assert.match(errors.runErrorMessage({ status: 503 }), /später/);
  assert.match(errors.runErrorMessage(new Error('x')), /nicht synchronisiert/);
});

test('summarizes sync results', () => {
  assert.equal(errors.syncResultMessage(null), null);
  assert.match(errors.syncResultMessage({ found: 0 }), /Keine neuen Läufe/);
  assert.equal(errors.syncResultMessage({ found: 3, created: 0, updated: 0 }), 'Alles aktuell.');
  assert.equal(errors.syncResultMessage({ found: 3, created: 1, updated: 0 }), '1 neuer Lauf.');
  assert.equal(errors.syncResultMessage({ found: 3, created: 2, updated: 1 }), '2 neue Läufe, 1 aktualisiert.');
});

test('tracker apps launch app first, then the platform store', () => {
  const strava = trackerApps.getTrackerApp('strava');
  assert.deepEqual(trackerApps.trackerLaunchUrls(strava, 'ios'), ['strava://', strava.iosStoreUrl]);
  assert.deepEqual(trackerApps.trackerLaunchUrls(strava, 'android'), ['strava://', 'market://details?id=com.strava']);
  assert.deepEqual(trackerApps.trackerLaunchUrls(strava, 'web'), ['strava://']);
  assert.deepEqual(trackerApps.trackerLaunchUrls(trackerApps.getTrackerApp('watch'), 'ios'), []);
  assert.equal(trackerApps.getTrackerApp('unknown').id, trackerApps.DEFAULT_TRACKER_APP_ID);
});

function createStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    async getItem(key) { return values.has(key) ? values.get(key) : null; },
    async setItem(key, value) { values.set(key, value); },
    async removeItem(key) { values.delete(key); },
  };
}

test('preferences persist tracker app and health link, ignoring garbage', async () => {
  const prefs = loadModule('./services/runPreferences.js', {
    '@react-native-async-storage/async-storage': { default: createStorage() },
    '../../../../lib/logger': { logger: { warn() {} } },
    '../data/trackerApps': trackerApps,
  });
  const storage = createStorage({ 'grow.running.trackerApp.v1': 'evil' });
  assert.equal(await prefs.loadTrackerAppId(storage), 'strava');
  await prefs.saveTrackerAppId('nike', storage);
  assert.equal(await prefs.loadTrackerAppId(storage), 'nike');
  await prefs.saveTrackerAppId('evil', storage);
  assert.equal(await prefs.loadTrackerAppId(storage), 'nike');

  assert.equal(await prefs.loadHealthLinked(storage), false);
  await prefs.saveHealthLinked(true, storage);
  assert.equal(await prefs.loadHealthLinked(storage), true);
  await prefs.saveHealthLinked(false, storage);
  assert.equal(storage.values.has('grow.running.healthLinked.v1'), false);

  const broken = { getItem: async () => { throw new Error('io'); } };
  assert.equal(await prefs.loadHealthLinked(broken), false);
  assert.equal(await prefs.loadTrackerAppId(broken), 'strava');
});
