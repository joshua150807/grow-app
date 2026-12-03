const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function loadModule(relativePath) {
  const filename = path.resolve(__dirname, relativePath);
  const code = transformFileSync(filename, { babelrc: false, configFile: false, plugins: [transformModulesCommonJs] }).code;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', '__filename', '__dirname', code)(require, module, module.exports, filename, path.dirname(filename));
  return module.exports;
}

const { normalizeStatisticsPeriod, normalizeStatisticsTool, STATISTICS_PERIOD_LABELS } = loadModule('./statisticsLabels.js');

test('accepts known periods and falls back to "day" for anything else', () => {
  for (const key of ['day', 'week', 'month', 'year', 'all']) assert.equal(normalizeStatisticsPeriod(key), key);
  assert.equal(normalizeStatisticsPeriod(['month', 'year']), 'month');
  for (const value of [undefined, null, '', 'decade', 42, ['decade']]) assert.equal(normalizeStatisticsPeriod(value), 'day');
  assert.equal(STATISTICS_PERIOD_LABELS.all, 'Gesamt');
});

test('accepts known tools only', () => {
  assert.equal(normalizeStatisticsTool('training'), 'training');
  assert.equal(normalizeStatisticsTool(['habits']), 'habits');
  for (const value of [undefined, 'nutrition', 'toString', '__proto__']) assert.equal(normalizeStatisticsTool(value), null);
});
