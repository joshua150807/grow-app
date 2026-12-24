const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function loadHook({ enabled, session, stateOverrides = {}, executeEffects = false, savedSession = null, finalizeImpl, appBlockStatus = 'off' }) {
  const filename = path.resolve(__dirname, './useDeepWorkSession.js');
  const code = transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    plugins: [transformModulesCommonJs],
  }).code;
  const refs = [];
  const appBlockCalls = [];
  const alerts = [];
  const effects = [];
  const saved = [];
  const finalized = [];
  const legacyCompleted = [];
  let syncTriggers = 0;
  let authReads = 0;
  let authChangeHandler = null;
  const restoreOwners = [];
  let stateIndex = 0;
  const react = {
    useCallback: (callback) => callback,
    useEffect: (callback) => {
      if (executeEffects) effects.push(callback);
    },
    useRef: (initialValue) => {
      const ref = { current: initialValue };
      refs.push(ref);
      return ref;
    },
    useState: (initialValue) => {
      const index = stateIndex++;
      const value = Object.prototype.hasOwnProperty.call(stateOverrides, index)
        ? stateOverrides[index]
        : initialValue;
      return [value, () => {}];
    },
  };
  const animatedValue = { stopAnimation() {}, setValue() {} };
  const localRequire = (request) => {
    const mocks = {
      react,
      'react-native': {
        Alert: { alert(title) { alerts.push(title); } },
        Animated: {
          Value: function Value() { return animatedValue; },
          loop: () => ({ start() {}, stop() {} }),
          sequence: () => ({}),
          timing: () => ({}),
        },
        AppState: {
          currentState: 'active',
          addEventListener: () => ({ remove() {} }),
        },
      },
      'expo-audio': { useAudioPlayer: () => ({ seekTo() {}, play() {} }) },
      '../../../../lib/logger': { logger: { debug() {} } },
      '../services/deepWorkAppBlock': {
        isAppBlockActive: async () => false,
        startAppBlock: async (endsAt) => { appBlockCalls.push(['start', endsAt]); return appBlockStatus; },
        pauseAppBlock: async () => { appBlockCalls.push(['pause']); },
        resumeAppBlock: async (endsAt) => { appBlockCalls.push(['resume', endsAt]); return true; },
        stopAppBlock: async () => { appBlockCalls.push(['stop']); },
      },
      '../services/deepWorkStore': {
        saveDeepWorkSession: async (value) => { saved.push(value); },
        clearDeepWorkSession: async () => {},
        getSavedDeepWorkSession: async (owner) => {
          restoreOwners.push(owner);
          return typeof savedSession === 'function' ? savedSession(owner) : savedSession;
        },
        claimLegacyDeepWorkData: async () => ({ claimed: true }),
        finalizeDeepWorkSession: async (value) => {
          finalized.push(value);
          if (finalizeImpl) return finalizeImpl(value);
          return null;
        },
        addCompletedDeepWorkSession: async (value) => { legacyCompleted.push(value); },
        getExpiredRunningDeepWorkSeconds: async () => 0,
      },
      '../services/deepWorkClientId': { createDeepWorkClientSessionId: () => 'stable-client-id' },
      '../services/deepWorkSyncConfig': { isDeepWorkSyncEnabled: () => enabled },
      '../services/deepWorkSyncWorker': {
        triggerDeepWorkSyncForCurrentUser: async () => { syncTriggers += 1; },
      },
      '../../../../services/supabaseClient': {
        supabase: { auth: {
          getSession: async () => { authReads += 1; return { data: { session } }; },
          onAuthStateChange: (handler) => {
            authChangeHandler = handler;
            return { data: { subscription: { unsubscribe() {} } } };
          },
        } },
      },
      '../utils/deepWorkUtils': { DEFAULT_SESSION_MINUTES: 25, EXAMPLE_CATEGORIES: ['Fokus'] },
      '../../../../assets/sounds/deepwork-done.mp3': 1,
      '../../../../hooks/useBackgroundTimerNotifications': { useBackgroundTimerNotifications: () => {} },
      '../../../../lib/timerNotifications': {
        ensureTimerNotificationPermission: async () => false,
        formatClockTime: () => '12:00',
      },
    };
    if (Object.prototype.hasOwnProperty.call(mocks, request)) return mocks[request];
    return require(request);
  };
  const module = { exports: {} };
  new Function('require', 'module', 'exports', '__filename', '__dirname', code)(
    localRequire, module, module.exports, filename, path.dirname(filename)
  );
  const originalSetInterval = global.setInterval;
  const originalClearInterval = global.clearInterval;
  global.setInterval = () => 1;
  global.clearInterval = () => {};
  const result = module.exports.useDeepWorkSession();
  for (const effect of effects) effect();
  global.setInterval = originalSetInterval;
  global.clearInterval = originalClearInterval;
  return {
    result, refs, appBlockCalls, alerts, saved, finalized, legacyCompleted, restoreOwners,
    emitAuthChange: (nextSession) => authChangeHandler?.('SIGNED_IN', nextSession),
    getAuthReads: () => authReads,
    getSyncTriggers: () => syncTriggers,
  };
}

test('disabled start preserves legacy shape and does not read auth', async () => {
  const harness = loadHook({ enabled: false, session: null });
  await harness.result.startSession();
  assert.equal(harness.getAuthReads(), 0);
  assert.equal(harness.saved.length, 1);
  assert.equal(harness.saved[0].ownerUserId, undefined);
  assert.equal(harness.saved[0].clientSessionId, undefined);
  assert.equal(harness.saved[0].startedAt, undefined);
});

test('enabled start reads existing auth and persists owner and stable id before start', async () => {
  const harness = loadHook({ enabled: true, session: { user: { id: 'user-a' } } });
  await harness.result.startSession();
  assert.equal(harness.getAuthReads(), 1);
  assert.equal(harness.saved.length, 1);
  assert.equal(harness.saved[0].schemaVersion, 2);
  assert.equal(harness.saved[0].ownerUserId, 'user-a');
  assert.equal(harness.saved[0].clientSessionId, 'stable-client-id');
  assert.match(harness.saved[0].startedAt, /^\d{4}-\d{2}-\d{2}T/);
});

test('enabled start without auth persists a non-claimable ownerless v2 session', async () => {
  const harness = loadHook({ enabled: true, session: null });
  await harness.result.startSession();
  assert.equal(harness.saved.length, 1);
  assert.equal(harness.saved[0].schemaVersion, 2);
  assert.equal(harness.saved[0].ownerUserId, null);
  assert.equal(harness.saved[0].clientSessionId, 'stable-client-id');
  assert.equal(harness.saved[0].legacyClaimEligible, false);
});

test('manual completion forwards positive elapsed duration to central finalization', async () => {
  const harness = loadHook({ enabled: true, session: { user: { id: 'user-a' } } });
  harness.refs[5].current = {
    phase: 'paused', remaining: 30, totalMinutes: 1, taskName: 'Task', category: 'Fokus',
    endTimestamp: null, ownerUserId: 'user-a', clientSessionId: 'stable-client-id',
    startedAt: '2026-07-19T10:00:00.000Z', completionTimestamp: null,
  };
  await harness.result.endSession();
  assert.equal(harness.finalized.length, 1);
  assert.equal(harness.finalized[0].durationSeconds, 30);
  assert.equal(harness.finalized[0].session.clientSessionId, 'stable-client-id');
});

test('manual completion with zero elapsed duration delegates zero without creating another path', async () => {
  const harness = loadHook({ enabled: true, session: { user: { id: 'user-a' } } });
  harness.refs[5].current = {
    phase: 'paused', remaining: 60, totalMinutes: 1, taskName: 'Task', category: 'Fokus',
    endTimestamp: null, ownerUserId: 'user-a', clientSessionId: 'stable-client-id',
    startedAt: '2026-07-19T10:00:00.000Z', completionTimestamp: null,
  };
  await harness.result.endSession();
  assert.equal(harness.finalized.length, 1);
  assert.equal(harness.finalized[0].durationSeconds, 0);
});

test('natural timer expiry delegates once to central finalization', async () => {
  const harness = loadHook({
    enabled: true,
    session: null,
    executeEffects: true,
    stateOverrides: { 0: 'running', 3: 1, 4: 0, 5: 1, 6: 'active' },
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(harness.finalized.length, 1);
  assert.equal(harness.finalized[0].durationSeconds, 60);
});

test('disabled natural expiry preserves independent legacy history and clear path', async () => {
  const harness = loadHook({
    enabled: false,
    session: null,
    executeEffects: true,
    stateOverrides: { 0: 'running', 3: 1, 4: 0, 5: 1, 6: 'active' },
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(harness.legacyCompleted, [60]);
  assert.equal(harness.finalized.length, 0);
  assert.equal(harness.getAuthReads(), 0);
});

test('restore requests only the current owner and does not expose a foreign session', async () => {
  const harness = loadHook({
    enabled: true,
    session: { user: { id: 'user-b' } },
    savedSession: null,
    executeEffects: true,
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(harness.restoreOwners.includes('user-b'));
  assert.equal(harness.result.phase, 'idle');
});

test('foreign user cannot pause, resume or manually finalize the stored owner session', async () => {
  const harness = loadHook({ enabled: true, session: { user: { id: 'user-b' } } });
  harness.refs[5].current = {
    phase: 'paused', remaining: 30, totalMinutes: 1, taskName: 'A', category: 'Fokus',
    endTimestamp: null, ownerUserId: 'user-a', clientSessionId: 'session-a',
  };
  await harness.result.togglePause();
  await harness.result.endSession();
  assert.equal(harness.saved.length, 0);
  assert.equal(harness.finalized.length, 0);
});

test('auth changes hide foreign state and reload only the matching owner session', async () => {
  const ownerSession = {
    phase: 'paused', remaining: 30, totalSeconds: 60, taskName: 'A', category: 'Fokus',
    ownerUserId: 'user-a', clientSessionId: 'session-a',
  };
  const harness = loadHook({
    enabled: true,
    session: { user: { id: 'user-a' } },
    executeEffects: true,
    savedSession: (owner) => (owner === 'user-a' ? ownerSession : null),
  });
  await new Promise((resolve) => setImmediate(resolve));
  harness.emitAuthChange(null);
  harness.emitAuthChange({ user: { id: 'user-b' } });
  harness.emitAuthChange({ user: { id: 'user-a' } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(harness.restoreOwners.includes(null));
  assert.ok(harness.restoreOwners.includes('user-b'));
  assert.equal(harness.restoreOwners.at(-1), 'user-a');
  assert.equal(harness.saved.length, 0);
  assert.equal(harness.finalized.length, 0);
});

test('natural and manual completion share one in-flight finalization', async () => {
  let release;
  const blocked = new Promise((resolve) => { release = resolve; });
  const harness = loadHook({
    enabled: true,
    session: null,
    finalizeImpl: () => blocked,
    executeEffects: true,
    stateOverrides: { 0: 'running', 3: 1, 4: 0, 5: 1, 6: 'active' },
  });
  const manual = harness.result.endSession();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(harness.finalized.length, 1);
  release();
  await manual;
  assert.equal(harness.finalized.length, 1);
});

test('successful local finalization immediately triggers background sync', async () => {
  const harness = loadHook({ enabled: true, session: { user: { id: 'user-a' } } });
  await harness.result.startSession();
  await harness.result.endSession();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(harness.getSyncTriggers(), 1);
});

test('finalization conflict counts as done when the session was already completed elsewhere', async () => {
  const harness = loadHook({
    enabled: true,
    session: { user: { id: 'user-a' } },
    savedSession: null,
    finalizeImpl: () => {
      const error = new Error('conflict');
      error.code = 'DEEP_WORK_COMPLETION_INTENT_CONFLICT';
      throw error;
    },
  });
  harness.refs[5].current = {
    phase: 'running', remaining: 0, totalMinutes: 1, taskName: 'Task', category: 'Fokus',
    endTimestamp: Date.now() - 1000, ownerUserId: 'user-a', clientSessionId: 'stable-client-id',
    startedAt: '2026-07-19T10:00:00.000Z', completionIntent: null,
  };
  await harness.result.endSession();
  assert.equal(harness.finalized.length, 1);
  assert.deepEqual(harness.restoreOwners, ['user-a']);
  assert.equal(harness.getSyncTriggers(), 1);
});

test('token refresh for the same user does not reload (and re-finalize) a running session', async () => {
  const harness = loadHook({
    enabled: true,
    session: { user: { id: 'user-a' } },
    executeEffects: true,
    savedSession: null,
  });
  await new Promise((resolve) => setImmediate(resolve));
  const readsBefore = harness.restoreOwners.length;
  harness.refs[5].current = {
    ...harness.refs[5].current,
    phase: 'running', ownerUserId: 'user-a', clientSessionId: 'stable-client-id',
    endTimestamp: Date.now() - 1000,
  };
  harness.emitAuthChange({ user: { id: 'user-a' } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(harness.restoreOwners.length, readsBefore);
});

test('app block: start uses the session end and only a failed block warns', async () => {
  const blocked = loadHook({ enabled: false, session: null, appBlockStatus: 'blocked' });
  await blocked.result.startSession();
  assert.deepEqual(blocked.appBlockCalls, [['start', blocked.saved[0].endTimestamp]]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(blocked.alerts, []);

  const failed = loadHook({ enabled: false, session: null, appBlockStatus: 'failed' });
  await failed.result.startSession();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(failed.alerts, ['Apps sind nicht gesperrt']);
});

test('app block: pause frees the apps, resume blocks until the new end, ending frees them', async () => {
  const harness = loadHook({ enabled: false, session: null });
  const snapshot = {
    phase: 'running', remaining: 60, totalMinutes: 1, taskName: 'T', category: 'Fokus',
    endTimestamp: Date.now() + 60_000, ownerUserId: null, clientSessionId: null,
  };
  harness.refs[5].current = snapshot;
  harness.result.togglePause();
  assert.deepEqual(harness.appBlockCalls, [['pause']]);

  harness.refs[5].current = { ...snapshot, phase: 'paused', remaining: 30, endTimestamp: null };
  const before = Date.now();
  harness.result.togglePause();
  assert.equal(harness.appBlockCalls[1][0], 'resume');
  assert.ok(harness.appBlockCalls[1][1] >= before + 30_000);

  await harness.result.endSession();
  assert.deepEqual(harness.appBlockCalls[2], ['stop']);
});

test('app block: natural expiry frees the apps', async () => {
  const harness = loadHook({
    enabled: true, session: null, executeEffects: true,
    stateOverrides: { 0: 'running', 3: 1, 4: 0, 5: 1, 6: 'active' },
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(harness.appBlockCalls.some(([name]) => name === 'stop'));
});
