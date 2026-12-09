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

test('assign candidates are free runs from the last 3 days', () => {
  const now = Date.parse('2026-12-03T12:00:00.000Z');
  const runs = [
    { id: 'a', startedAt: '2026-12-03T07:00:00.000Z', trainingSessionId: null },
    { id: 'b', startedAt: '2026-12-02T07:00:00.000Z', trainingSessionId: 's1' },
    { id: 'c', startedAt: '2026-11-29T07:00:00.000Z', trainingSessionId: null },
    { id: 'd', startedAt: '2026-11-30T13:00:00.000Z', trainingSessionId: null },
  ];
  assert.deepEqual(errors.assignCandidates(runs, now).map((run) => run.id), ['a', 'd']);
  assert.deepEqual(errors.assignCandidates(null, now), []);
});

test('assign errors have specific messages', () => {
  assert.match(errors.assignErrorMessage({ code: 'RUN_ALREADY_ASSIGNED' }), /schon/);
  assert.match(errors.assignErrorMessage({ code: 'TRAINING_DAY_NOT_FOUND' }), /existiert nicht mehr/);
  assert.match(errors.assignErrorMessage({ code: 'TRAINING_DAY_NOT_RUN' }), /Lauf-Einheiten/);
  assert.match(errors.assignErrorMessage({ code: 'PROFILE_API_NETWORK_ERROR' }), /Internetverbindung/);
  assert.match(errors.assignErrorMessage(new Error('x')), /Der Lauf konnte nicht eingetragen werden/);
});

test('assignRun posts the day id and normalizes the linked run', async () => {
  const mapper = loadModule('./services/runImportMapper.js');
  let call = null;
  const request = async (pathName, init) => {
    call = [pathName, init.method, JSON.parse(init.body)];
    return {
      created: true,
      run: {
        id: 'r1', source: 'apple_health', source_app_name: null, started_at: 's', ended_at: 'e',
        duration_seconds: 1800, distance_meters: null, pace_seconds_per_km: null,
        training_session_id: '9', training_day_id: '42', training_day_name: 'Zone 2',
      },
    };
  };
  const api = loadModule('./services/runsApi.js', {
    '../../../profile/services/profiles': { ProfileApiError: Error, requestProfileV1: request },
    './runImportMapper': mapper,
    '../utils/plannedRun': loadModule('./utils/plannedRun.js'),
  });
  const result = await api.assignRun('r1', { kind: 'legacy', dayId: 42 }, { request });
  assert.deepEqual(call, ['/v1/runs/r1/assign', 'POST', { day_id: '42' }]);
  assert.equal(result.created, true);
  assert.equal(result.run.trainingSessionId, '9');
  assert.equal(result.run.trainingDayId, '42');
  assert.equal(result.run.trainingDayName, 'Zone 2');
});

test('assignRun posts plan and unit for Training V2 and normalizes the V2 link', async () => {
  const mapper = loadModule('./services/runImportMapper.js');
  let call = null;
  const request = async (pathName, init) => {
    call = [pathName, JSON.parse(init.body)];
    return {
      created: true,
      run: {
        id: 'r1', source: 'health_connect', started_at: 's', ended_at: 'e', duration_seconds: 1800,
        training_session_v2_id: 'sv2', training_plan_id: 'p1', training_unit_id: 'u1', training_unit_name: 'Lockerer Lauf',
      },
    };
  };
  const api = loadModule('./services/runsApi.js', {
    '../../../profile/services/profiles': { ProfileApiError: Error, requestProfileV1: request },
    './runImportMapper': mapper,
    '../utils/plannedRun': loadModule('./utils/plannedRun.js'),
  });
  const result = await api.assignRun('r1', { kind: 'v2', planId: 'p1', unitId: 'u1', name: 'x' }, { request });
  assert.deepEqual(call, ['/v1/runs/r1/assign', { plan_id: 'p1', unit_id: 'u1' }]);
  assert.equal(result.run.trainingSessionV2Id, 'sv2');
  assert.equal(result.run.trainingUnitId, 'u1');
  assert.equal(result.run.trainingUnitName, 'Lockerer Lauf');
});

test('parsePlannedTarget prefers Training V2 params and falls back to the old day', () => {
  const { parsePlannedTarget } = loadModule('./utils/plannedRun.js');
  assert.deepEqual(parsePlannedTarget({ planId: 'p', unitId: 'u', unitName: 'Lauf', dayId: '7' }),
    { kind: 'v2', planId: 'p', unitId: 'u', name: 'Lauf' });
  assert.deepEqual(parsePlannedTarget({ dayId: ['7'], dayName: 'Zone 2' }), { kind: 'legacy', dayId: '7', name: 'Zone 2' });
  assert.equal(parsePlannedTarget({ planId: 'p' }), null);
  assert.equal(parsePlannedTarget({ planId: ' ', unitId: 'u' }), null);
  assert.equal(parsePlannedTarget(), null);
});

test('findDoneRun matches the planned unit within 24 hours only', () => {
  const { findDoneRun } = loadModule('./utils/plannedRun.js');
  const now = Date.parse('2026-12-09T12:00:00.000Z');
  const v2 = { kind: 'v2', planId: 'p', unitId: 'u' };
  const recent = { id: 'a', trainingUnitId: 'u', startedAt: '2026-12-09T07:00:00.000Z' };
  const old = { id: 'b', trainingUnitId: 'u', startedAt: '2026-12-07T07:00:00.000Z' };
  const other = { id: 'c', trainingUnitId: 'x', startedAt: '2026-12-09T08:00:00.000Z' };
  assert.equal(findDoneRun([old, other, recent], v2, now), recent);
  assert.equal(findDoneRun([old, other], v2, now), null);
  assert.equal(findDoneRun([{ id: 'd', trainingDayId: 7, startedAt: recent.startedAt }], { kind: 'legacy', dayId: '7' }, now).id, 'd');
  assert.equal(findDoneRun([recent], null, now), null);
});

test('assignCandidates skips runs already linked to the old plan or to Training V2', () => {
  const { assignCandidates } = loadModule('./utils/runErrors.js');
  const now = Date.parse('2026-12-09T12:00:00.000Z');
  const startedAt = '2026-12-09T07:00:00.000Z';
  const runs = [
    { id: 'free', startedAt },
    { id: 'legacy', startedAt, trainingSessionId: '1' },
    { id: 'v2', startedAt, trainingSessionV2Id: 's' },
  ];
  assert.deepEqual(assignCandidates(runs, now).map((run) => run.id), ['free']);
});

test('completeRunUnitWithoutRun saves an untimed completed V2 run session with the given key', async () => {
  const { completeRunUnitWithoutRun } = loadModule('./services/runUnitCompletion.js', {
    '../../training-v2/services/trainingV2Api': {},
    '../../training-v2/services/trainingV2SessionDraftStorage': {},
    '../../training-v2/services/trainingV2LogicalId': {},
  });
  let call = null;
  await completeRunUnitWithoutRun({ kind: 'v2', planId: 'p', unitId: 'u' }, 'key-1', {
    requireOwner: async () => 'owner-1',
    createSession: async (input, options) => { call = [input, options]; return { session: { id: 's' } }; },
  });
  assert.deepEqual(call, [{
    planId: 'p', unitId: 'u', status: 'completed', idempotencyKey: 'key-1',
    startedAt: null, endedAt: null, pausedDurationSeconds: 0, exercises: [],
  }, { ownerId: 'owner-1' }]);
  await assert.rejects(completeRunUnitWithoutRun({ kind: 'legacy', dayId: '7' }, 'k'));
});
