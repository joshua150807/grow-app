const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

const { setExtensionDeploymentTarget } = require('../../../../plugins/withScreenTimeExtensionTargets');

const PREFERENCES = '@deep_work_app_block_preferences';
const ACTIVE = '@deep_work_app_block_active';

function load({ native = true, platform = 'ios', authorized = true, selection = true, enabled = true, monitoringFails = false } = {}) {
  const calls = [];
  const storage = new Map();
  if (enabled) storage.set(PREFERENCES, JSON.stringify({ enabled: true }));
  let blocking = false;
  const screenTime = {
    getAuthorizationStatus: () => (authorized ? 2 : 1),
    getFamilyActivitySelectionId: () => (selection ? 'token' : undefined),
    activitySelectionMetadata: () => ({ applicationCount: 3 }),
    configureActions: (value) => calls.push(['configure', value]),
    startMonitoring: async (name, schedule) => {
      calls.push(['monitor', schedule]);
      if (monitoringFails) throw new Error('intervalTooShort');
    },
    stopMonitoring: () => calls.push(['stopMonitoring']),
    updateShield: () => calls.push(['shield']),
    clearWhitelist: () => calls.push(['clearWhitelist']),
    addSelectionToWhitelistAndUpdateBlock: () => calls.push(['allow']),
    enableBlockAllMode: () => { blocking = true; calls.push(['block']); },
    disableBlockAllMode: () => { blocking = false; calls.push(['unblock']); },
    isShieldActive: () => blocking,
  };
  const mocks = {
    '@react-native-async-storage/async-storage': {
      __esModule: true,
      default: {
        getItem: async (key) => storage.get(key) ?? null,
        setItem: async (key, value) => { storage.set(key, value); },
        removeItem: async (key) => { storage.delete(key); },
      },
    },
    'react-native': { Platform: { OS: platform } },
    expo: { requireOptionalNativeModule: () => (native ? {} : null) },
    'react-native-device-activity': screenTime,
    '../../../../modules/app-block': {
      isAppBlockModuleAvailable: () => native,
      allowWebsites: () => calls.push(['websites']),
    },
    '../../../../lib/logger': { logger: { debug() {} } },
  };
  const filename = path.resolve(__dirname, './deepWorkAppBlock.js');
  const { code } = transformFileSync(filename, { babelrc: false, configFile: false, plugins: [transformModulesCommonJs] });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)((request) => {
    if (request in mocks) return mocks[request];
    throw new Error(`Unexpected import ${request}`);
  }, module, module.exports);
  return {
    api: module.exports, calls, storage,
    names: () => calls.map(([name]) => name),
    isBlocking: () => blocking,
    setBlocking: (value) => { blocking = value; },
  };
}

function toMs({ year, month, day, hour, minute, second }) {
  return new Date(year, month - 1, day, hour, minute, second).getTime();
}

test('nothing happens without the native module, on Android or while switched off', async () => {
  for (const options of [{ native: false }, { platform: 'android' }, { enabled: false }]) {
    const { api, calls } = load(options);
    assert.equal(await api.startAppBlock(Date.now() + 3_600_000), 'off');
    await api.stopAppBlock();
    await api.releaseStaleAppBlock();
    assert.deepEqual(calls, []);
  }
});

test('the release is scheduled with iOS before anything is blocked, websites are freed last', async () => {
  const { api, names } = load();
  assert.equal(await api.startAppBlock(Date.now() + 3_600_000), 'blocked');
  assert.deepEqual(names(), [
    'configure', 'configure', 'monitor', 'shield', 'clearWhitelist', 'allow', 'block', 'websites',
  ]);
  assert.equal(await api.isAppBlockActive(), true);
});

test('if iOS rejects the schedule, no app stays blocked', async () => {
  const { api, names, isBlocking, storage } = load({ monitoringFails: true });
  assert.equal(await api.startAppBlock(Date.now() + 3_600_000), 'failed');
  assert.ok(!names().includes('block'));
  assert.equal(isBlocking(), false);
  assert.equal(storage.has(ACTIVE), false);
});

test('missing permission reports a failed block', async () => {
  const { api, calls } = load({ authorized: false });
  assert.equal(await api.startAppBlock(Date.now() + 3_600_000), 'failed');
  assert.deepEqual(calls, []);
});

test('without a selection every app is blocked and the picker selection is not read', async () => {
  const { api, names } = load({ selection: false });
  assert.equal(api.getAllowedAppCount(), 0);
  await api.startAppBlock(Date.now() + 3_600_000);
  assert.ok(!names().includes('allow'));
  assert.ok(names().includes('block'));
});

test('long sessions end with the schedule, short ones with its warning', () => {
  const { api } = load();
  const now = new Date(2027, 0, 31, 23, 50, 10, 400).getTime();

  const long = api.buildReleaseSchedule(now, now + 60 * 60_000);
  assert.equal(long.warningTime, undefined);
  assert.equal(long.repeats, false);
  assert.ok(toMs(long.intervalEnd) >= now + 60 * 60_000);

  const endsAt = now + 5 * 60_000;
  const short = api.buildReleaseSchedule(now, endsAt);
  assert.ok(toMs(short.intervalEnd) - toMs(short.intervalStart) >= 15 * 60_000);
  const warningAt = toMs(short.intervalEnd) - (short.warningTime.minute * 60 + short.warningTime.second) * 1000;
  assert.ok(warningAt >= endsAt && warningAt < endsAt + 1000);
});

test('a late "ended" event from an older schedule cannot free a newer block', async () => {
  const { api, calls } = load();
  const endsAt = Date.now() + 3_600_000;
  await api.startAppBlock(endsAt);
  for (const [, { actions }] of calls.filter(([name]) => name === 'configure')) {
    assert.equal(actions[0].type, 'disableBlockAllMode');
    const earliest = actions[0].neverTriggerBefore.getTime();
    assert.ok(earliest <= endsAt && earliest > endsAt - 5000);
  }
});

test('pause frees the apps and resume blocks again, but only if the session was blocked', async () => {
  const blocked = load();
  await blocked.api.startAppBlock(Date.now() + 3_600_000);
  await blocked.api.pauseAppBlock();
  assert.equal(blocked.isBlocking(), false);
  await blocked.api.releaseStaleAppBlock();
  assert.equal(await blocked.api.resumeAppBlock(Date.now() + 1_800_000), true);
  assert.equal(blocked.isBlocking(), true);

  const open = load({ enabled: false });
  await open.api.pauseAppBlock();
  assert.equal(await open.api.resumeAppBlock(Date.now() + 1_800_000), false);
  assert.equal(open.isBlocking(), false);
});

test('ending right after starting leaves nothing blocked', async () => {
  const { api, isBlocking } = load();
  const start = api.startAppBlock(Date.now() + 3_600_000);
  const stop = api.stopAppBlock();
  await Promise.all([start, stop]);
  assert.equal(isBlocking(), false);
});

test('stale cleanup keeps a running block and frees expired or orphaned ones', async () => {
  const running = load();
  await running.api.startAppBlock(Date.now() + 3_600_000);
  await running.api.releaseStaleAppBlock();
  assert.equal(running.isBlocking(), true);

  running.storage.set(ACTIVE, JSON.stringify({ endsAt: Date.now() - 1 }));
  await running.api.releaseStaleAppBlock();
  assert.equal(running.isBlocking(), false);
  assert.equal(running.storage.has(ACTIVE), false);

  const orphaned = load();
  orphaned.setBlocking(true);
  await orphaned.api.releaseStaleAppBlock();
  assert.equal(orphaned.isBlocking(), false);
});

test('config plugin lowers only the Screen Time extensions', () => {
  const block = (plist) => `buildSettings = {\n\t\t\t\tINFOPLIST_FILE = ${plist};\n\t\t\t\tIPHONEOS_DEPLOYMENT_TARGET = 18.0;\n\t\t\t};`;
  const source = [block('../targets/ShieldAction/Info.plist'), block('Other/Info.plist')].join('\n');
  const { result, changed } = setExtensionDeploymentTarget(source, '16.4');
  assert.equal(changed, 1);
  assert.equal(result.match(/= 16\.4;/g).length, 1);
  assert.equal(result.match(/= 18\.0;/g).length, 1);
});
