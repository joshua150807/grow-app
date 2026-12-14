const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const Module = require('node:module');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function load() {
  const filename = path.resolve(__dirname, './activeTrainingStore.js');
  const { code } = transformFileSync(filename, { babelrc: false, configFile: false, plugins: [transformModulesCommonJs] });
  const mod = new Module(filename, module);
  mod._compile(code, filename);
  return mod.exports;
}

test('the open training is shown to listeners and only its own screen clears it', () => {
  const store = load();
  const seen = [];
  const unsubscribe = store.subscribeActiveTraining((value) => seen.push(value));
  const back = () => {};
  store.setActiveTraining({ restEndsAt: null, returnToTraining: back });
  store.updateActiveTraining({ restEndsAt: 1234 });
  assert.equal(store.getActiveTraining().restEndsAt, 1234);
  store.clearActiveTraining(() => {});
  assert.ok(store.getActiveTraining(), 'another screen must not clear this training');
  store.clearActiveTraining(back);
  assert.equal(store.getActiveTraining(), null);
  store.updateActiveTraining({ restEndsAt: 1 });
  assert.equal(store.getActiveTraining(), null);
  unsubscribe();
  assert.equal(seen.length, 3);
});
