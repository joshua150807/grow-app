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

const mapper = loadModule('./runImportMapper.js');
const NOW = Date.parse('2026-12-03T12:00:00.000Z');

class FakeApiError extends Error {
  constructor(message, { status = null, code = null } = {}) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const healthKitWorkout = {
  uuid: 'HK-1',
  sourceRevision: { source: { name: 'Strava', bundleIdentifier: 'com.strava.stravaride' } },
  startDate: new Date('2026-12-02T07:00:00.000Z'),
  endDate: new Date('2026-12-02T07:35:00.000Z'),
  duration: { unit: 's', quantity: 1800.4 },
  totalDistance: { unit: 'km', quantity: 6.04321 },
};

test('maps a HealthKit running workout to the import payload', () => {
  assert.deepEqual(mapper.mapHealthKitWorkout(healthKitWorkout, { now: NOW }), {
    source: 'apple_health',
    external_id: 'HK-1',
    source_app_name: 'Strava',
    source_app_id: 'com.strava.stravaride',
    started_at: '2026-12-02T07:00:00.000Z',
    ended_at: '2026-12-02T07:35:00.000Z',
    duration_seconds: 1800,
    distance_meters: 6043.2,
  });
});

test('converts miles and missing distance', () => {
  const miles = mapper.mapHealthKitWorkout({ ...healthKitWorkout, totalDistance: { unit: 'mi', quantity: 1 } }, { now: NOW });
  assert.equal(miles.distance_meters, 1609.3);
  const none = mapper.mapHealthKitWorkout({ ...healthKitWorkout, totalDistance: undefined }, { now: NOW });
  assert.equal(none.distance_meters, null);
  const unknownUnit = mapper.mapHealthKitWorkout({ ...healthKitWorkout, totalDistance: { unit: 'furlong', quantity: 3 } }, { now: NOW });
  assert.equal(unknownUnit.distance_meters, null);
});

test('clamps duration to the time range and falls back to elapsed time', () => {
  const tooLong = mapper.mapHealthKitWorkout({ ...healthKitWorkout, duration: { unit: 'min', quantity: 60 } }, { now: NOW });
  assert.equal(tooLong.duration_seconds, 35 * 60);
  const missing = mapper.mapHealthKitWorkout({ ...healthKitWorkout, duration: null }, { now: NOW });
  assert.equal(missing.duration_seconds, 35 * 60);
});

test('drops records the backend would reject', () => {
  assert.equal(mapper.mapHealthKitWorkout({ ...healthKitWorkout, endDate: healthKitWorkout.startDate }, { now: NOW }), null);
  assert.equal(mapper.mapHealthKitWorkout({ ...healthKitWorkout, uuid: '  ' }, { now: NOW }), null);
  assert.equal(mapper.mapHealthKitWorkout({ ...healthKitWorkout, endDate: new Date(NOW + 60_000) }, { now: NOW }), null);
  assert.equal(mapper.mapHealthKitWorkout({ ...healthKitWorkout, startDate: 'garbage' }, { now: NOW }), null);
  assert.equal(mapper.mapHealthKitWorkout({ ...healthKitWorkout, totalDistance: { unit: 'km', quantity: 5000 } }, { now: NOW }), null);
  assert.equal(mapper.mapHealthKitWorkout(null), null);
});

const healthConnectSession = {
  exerciseType: 56,
  startTime: '2026-12-02T07:00:00.000Z',
  endTime: '2026-12-02T07:40:00.000Z',
  metadata: { id: 'hc-1', dataOrigin: 'com.strava' },
};

test('maps a Health Connect running session with aggregated totals', () => {
  assert.deepEqual(
    mapper.mapHealthConnectSession(healthConnectSession, { distanceMeters: 7000.06, activeSeconds: 2100 }, { now: NOW }),
    {
      source: 'health_connect',
      external_id: 'hc-1',
      source_app_name: 'Strava',
      source_app_id: 'com.strava',
      started_at: '2026-12-02T07:00:00.000Z',
      ended_at: '2026-12-02T07:40:00.000Z',
      duration_seconds: 2100,
      distance_meters: 7000.1,
    },
  );
});

test('accepts treadmill sessions and ignores other exercise types', () => {
  const treadmill = mapper.mapHealthConnectSession({ ...healthConnectSession, exerciseType: 57 }, {}, { now: NOW });
  assert.equal(treadmill.duration_seconds, 40 * 60);
  assert.equal(treadmill.distance_meters, null);
  assert.equal(mapper.mapHealthConnectSession({ ...healthConnectSession, exerciseType: 8 }, {}, { now: NOW }), null);
  const unknownApp = mapper.mapHealthConnectSession({ ...healthConnectSession, metadata: { id: 'x', dataOrigin: 'org.example' } }, {}, { now: NOW });
  assert.equal(unknownApp.source_app_name, null);
  assert.equal(unknownApp.source_app_id, 'org.example');
});

test('dedupes and chunks runs', () => {
  const a = { source: 'apple_health', external_id: 'a' };
  const b = { source: 'apple_health', external_id: 'b' };
  assert.deepEqual(mapper.dedupeRuns([a, null, b, { ...a }]), [a, b]);
  const chunks = mapper.chunk(Array.from({ length: 250 }, (_, i) => i), 100);
  assert.deepEqual(chunks.map((c) => c.length), [100, 100, 50]);
  assert.deepEqual(mapper.chunk([]), []);
});

test('import window defaults to 30 days', () => {
  assert.equal(mapper.importWindowStart(NOW).toISOString(), '2026-11-03T12:00:00.000Z');
});

function loadApi(request) {
  return loadModule('./runsApi.js', {
    '../../../profile/services/profiles': { ProfileApiError: FakeApiError, requestProfileV1: request },
    './runImportMapper': mapper,
    '../utils/plannedRun': loadModule('../utils/plannedRun.js'),
  });
}

test('importRuns uploads in batches of 100 and sums the results', async () => {
  const calls = [];
  const request = async (pathName, init) => {
    const body = JSON.parse(init.body);
    calls.push([pathName, init.method, body.runs.length]);
    return { received: body.runs.length, created: body.runs.length - 1, updated: 1, unchanged: 0 };
  };
  const api = loadApi(request);
  const runs = Array.from({ length: 150 }, (_, i) => ({ source: 'apple_health', external_id: `id-${i}` }));
  const totals = await api.importRuns(runs, { request });
  assert.deepEqual(calls, [['/v1/runs/import', 'POST', 100], ['/v1/runs/import', 'POST', 50]]);
  assert.deepEqual(totals, { received: 150, created: 148, updated: 2, unchanged: 0 });
});

test('importRuns maps a timeout to RUNS_REQUEST_TIMEOUT', async () => {
  const request = (_path, init) => new Promise((_resolve, reject) => {
    if (init.signal.aborted) {
      reject(new Error('aborted'));
      return;
    }
    init.signal.addEventListener('abort', () => reject(new Error('aborted')));
  });
  const api = loadApi(request);
  await assert.rejects(
    api.importRuns([{ source: 'apple_health', external_id: 'x' }], {
      request,
      setTimeoutFn: (fn) => { fn(); return 1; },
      clearTimeoutFn: () => {},
    }),
    (error) => error.code === 'RUNS_REQUEST_TIMEOUT',
  );
});

test('fetchRuns builds the query and normalizes rows', async () => {
  let calledPath = null;
  const request = async (pathName) => {
    calledPath = pathName;
    return {
      runs: [{
        id: 'r1', source: 'health_connect', source_app_name: 'Strava',
        started_at: 's', ended_at: 'e', duration_seconds: 1800, distance_meters: 6000, pace_seconds_per_km: 300,
      }],
    };
  };
  const api = loadApi(request);
  const runs = await api.fetchRuns({ limit: 10, before: '2026-12-01T00:00:00.000Z' }, { request });
  assert.equal(calledPath, '/v1/runs?limit=10&before=2026-12-01T00%3A00%3A00.000Z');
  assert.deepEqual(runs, [{
    id: 'r1', source: 'health_connect', sourceAppName: 'Strava', startedAt: 's', endedAt: 'e',
    durationSeconds: 1800, distanceMeters: 6000, paceSecondsPerKm: 300,
    trainingSessionId: null, trainingDayId: null, trainingDayName: null,
    trainingSessionV2Id: null, trainingPlanId: null, trainingUnitId: null, trainingUnitName: null,
  }]);
});

function loadSync() {
  return loadModule('./runSync.js', {
    './healthRuns': {},
    './runsApi': { importRuns: async () => { throw new Error('not used'); } },
    './runPreferences': { loadTrackerAppId: async () => 'strava' },
  });
}

test('syncRunsFromHealth reports unavailable health data with a code', async () => {
  const { syncRunsFromHealth } = loadSync();
  await assert.rejects(
    syncRunsFromHealth({ healthModule: { getHealthAvailability: async () => 'update_required' } }),
    (error) => error.code === 'HEALTH_UPDATE_REQUIRED',
  );
  await assert.rejects(
    syncRunsFromHealth({ healthModule: { getHealthAvailability: async () => 'unavailable' } }),
    (error) => error.code === 'HEALTH_UNAVAILABLE',
  );
});

test('syncRunsFromHealth skips the upload when nothing was found', async () => {
  const { syncRunsFromHealth } = loadSync();
  let uploaded = false;
  const result = await syncRunsFromHealth({
    healthModule: { getHealthAvailability: async () => 'available', readRecentRuns: async () => [] },
    importFn: async () => { uploaded = true; },
  });
  assert.equal(uploaded, false);
  assert.deepEqual(result, { found: 0, received: 0, created: 0, updated: 0, unchanged: 0 });
});

test('syncRunsFromHealth uploads found runs', async () => {
  const { syncRunsFromHealth } = loadSync();
  const runs = [{ source: 'apple_health', external_id: 'a' }];
  const result = await syncRunsFromHealth({
    healthModule: { getHealthAvailability: async () => 'available', readRecentRuns: async () => runs },
    importFn: async (input) => ({ received: input.length, created: 1, updated: 0, unchanged: 0 }),
  });
  assert.deepEqual(result, { found: 1, received: 1, created: 1, updated: 0, unchanged: 0 });
});

function loadLoader() {
  return loadModule('./healthNativeLoader.js', {
    'react-native': { TurboModuleRegistry: { get: () => null } },
    '../../../../lib/logger': { logger: { warn: () => {} } },
  });
}

test('native loader returns null and never requires the library when the module is missing', () => {
  const { createNativeLibraryLoader } = loadLoader();
  let required = 0;
  const load = createNativeLibraryLoader('HealthConnect', () => { required += 1; return {}; }, {
    registry: { get: () => null },
  });
  assert.equal(load(), null);
  assert.equal(load(), null);
  assert.equal(required, 0);
});

test('native loader requires the library once when the module exists', () => {
  const { createNativeLibraryLoader } = loadLoader();
  let required = 0;
  const library = { ok: true };
  const load = createNativeLibraryLoader('NitroModules', () => { required += 1; return library; }, {
    registry: { get: (name) => (name === 'NitroModules' ? {} : null) },
  });
  assert.equal(load(), library);
  assert.equal(load(), library);
  assert.equal(required, 1);
});

test('native loader swallows errors thrown while loading the library', () => {
  const { createNativeLibraryLoader } = loadLoader();
  const load = createNativeLibraryLoader('HealthConnect', () => { throw new Error('getEnforcing failed'); }, {
    registry: { get: () => ({}) },
  });
  assert.equal(load(), null);
});

test('syncRunsFromHealth reports an outdated app build with its own code', async () => {
  const { syncRunsFromHealth } = loadSync();
  await assert.rejects(
    syncRunsFromHealth({ healthModule: { getHealthAvailability: async () => 'app_update_required' } }),
    (error) => error.code === 'HEALTH_APP_UPDATE_REQUIRED',
  );
});

function loadPlatformModule(file, registryGet) {
  return loadModule(file, {
    '../../../../lib/logger': { logger: { warn: () => {} } },
    './healthNativeLoader': loadModule('./healthNativeLoader.js', {
      'react-native': { TurboModuleRegistry: { get: registryGet } },
      '../../../../lib/logger': { logger: { warn: () => {} } },
    }),
    './runImportMapper': mapper,
  });
}

test('platform modules load without native modules and report an outdated build', async () => {
  for (const file of ['./healthRuns.ios.js', './healthRuns.android.js']) {
    const health = loadPlatformModule(file, () => null);
    assert.equal(await health.getHealthAvailability(), 'app_update_required', file);
    assert.equal(await health.requestHealthAccess(), false, file);
    assert.deepEqual(await health.readRecentRuns(), [], file);
    assert.equal(health.openHealthSettings(), false, file);
  }
});

test('HealthKit distance in "meters" (workout proxy unit) is kept', () => {
  const run = mapper.mapHealthKitWorkout({ ...healthKitWorkout, totalDistance: { unit: 'meters', quantity: 5012.34 } }, { now: NOW });
  assert.equal(run.distance_meters, 5012.3);
});

test('of overlapping runs the one from the chosen tracker app is imported', () => {
  const base = { source: 'apple_health', duration_seconds: 1800 };
  const watch = { ...base, external_id: 'watch', source_app_name: 'Apple Watch von Max', source_app_id: 'com.apple.health.ABC',
    started_at: '2026-12-02T07:00:00.000Z', ended_at: '2026-12-02T07:31:00.000Z', distance_meters: 5100 };
  const strava = { ...base, external_id: 'strava', source_app_name: 'Strava', source_app_id: 'com.strava.stravaride',
    started_at: '2026-12-02T07:00:30.000Z', ended_at: '2026-12-02T07:30:00.000Z', distance_meters: null };
  const later = { ...watch, external_id: 'later', started_at: '2026-12-03T07:00:00.000Z', ended_at: '2026-12-03T07:30:00.000Z' };
  assert.deepEqual(mapper.preferTrackerAppRuns([watch, strava, later], 'strava').map((run) => run.external_id), ['later', 'strava']);
  // "Uhr / andere App": no app preference, the record with a distance wins.
  assert.deepEqual(mapper.preferTrackerAppRuns([strava, watch], 'watch').map((run) => run.external_id), ['watch']);
});
