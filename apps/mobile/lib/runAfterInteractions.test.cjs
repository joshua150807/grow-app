const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const { loadModule } = require('../test-utils/loadModule.cjs');

const mobileRoot = path.resolve(__dirname, '..');
const { runAfterInteractions } = loadModule(path.join(__dirname, 'runAfterInteractions.js'));

test('runs the task once the JS thread is idle, and cancel stops it', async () => {
  const calls = [];
  const original = { request: globalThis.requestIdleCallback, cancel: globalThis.cancelIdleCallback };
  const pending = new Map();
  let nextId = 1;
  globalThis.requestIdleCallback = (callback, options) => { const id = nextId++; pending.set(id, { callback, options }); return id; };
  globalThis.cancelIdleCallback = (id) => pending.delete(id);
  try {
    runAfterInteractions(() => calls.push('a'));
    const cancelled = runAfterInteractions(() => calls.push('b'));
    cancelled.cancel();
    assert.equal(pending.size, 1);
    const [{ callback, options }] = pending.values();
    assert.equal(options.timeout, 500, 'never waits forever');
    callback();
    callback();
    assert.deepEqual(calls, ['a'], 'runs once, cancelled task never');
  } finally {
    globalThis.requestIdleCallback = original.request;
    globalThis.cancelIdleCallback = original.cancel;
  }
});

test('falls back to a timer without requestIdleCallback', async () => {
  const original = globalThis.requestIdleCallback;
  delete globalThis.requestIdleCallback;
  try {
    const calls = [];
    runAfterInteractions(() => calls.push('a'));
    runAfterInteractions(() => calls.push('b')).cancel();
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.deepEqual(calls, ['a']);
  } finally {
    if (original) globalThis.requestIdleCallback = original;
  }
});

// React Native removes APIs over time (InteractionManager in 0.88). A named import that the
// installed react-native no longer exports is undefined in release builds and crashes the
// screen that uses it, so every named import is checked against the real export list.
test('every name the app imports from react-native still exists in the installed version', () => {
  const rnRoot = path.dirname(require.resolve('react-native/package.json', { paths: [mobileRoot] }));
  const index = fs.readFileSync(path.join(rnRoot, 'index.js'), 'utf8');
  const exported = new Set([...index.matchAll(/^\s+get (\w+)\(\)/gm)].map((match) => match[1]));
  // Only a dev-mode stub that throws is left of it.
  exported.delete('InteractionManager');

  const missing = [];
  const skip = new Set(['node_modules', '.expo', 'ios', 'android', 'dist', 'coverage']);
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (skip.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      if (!/\.(jsx?|tsx?)$/.test(entry.name)) continue;
      const source = fs.readFileSync(full, 'utf8');
      for (const match of source.matchAll(/import\s*(?:\w+\s*,\s*)?\{([^}]*)\}\s*from\s*['"]react-native['"]/g)) {
        for (const raw of match[1].split(',')) {
          const name = raw.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0];
          if (name && !exported.has(name)) missing.push(`${name} in ${path.relative(mobileRoot, full)}`);
        }
      }
    }
  };
  walk(mobileRoot);
  assert.ok(exported.size > 50, 'read the export list');
  assert.deepEqual(missing, []);
});
