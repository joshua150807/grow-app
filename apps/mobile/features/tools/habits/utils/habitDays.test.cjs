const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

const filename = path.resolve(__dirname, './habitUtils.js');
const code = transformFileSync(filename, {
  babelrc: false,
  configFile: false,
  plugins: [transformModulesCommonJs],
}).code;
const moduleUnderTest = { exports: {} };
new Function('require', 'module', 'exports', '__filename', '__dirname', code)(
  require,
  moduleUnderTest,
  moduleUnderTest.exports,
  filename,
  path.dirname(filename)
);
const { getDayHeading, isFutureDayIndex } = moduleUnderTest.exports;

test('only days after today in the current week count as future', () => {
  // Today is Wednesday (index 2).
  assert.equal(isFutureDayIndex(0, 2), false);
  assert.equal(isFutureDayIndex(2, 2), false);
  assert.equal(isFutureDayIndex(3, 2), true);
  assert.equal(isFutureDayIndex(6, 2), true);
  // On Sunday nothing in the week lies ahead.
  assert.equal(isFutureDayIndex(6, 6), false);
  assert.equal(isFutureDayIndex(undefined, 2), false);
});

test('the heading names the selected day instead of always saying HEUTE', () => {
  assert.equal(getDayHeading(2, 2), 'HEUTE');
  assert.equal(getDayHeading(1, 2), 'GESTERN');
  assert.equal(getDayHeading(3, 2), 'MORGEN');
  assert.equal(getDayHeading(5, 2), 'SAMSTAG');
  assert.equal(getDayHeading(0, 2), 'MONTAG');
  // Sunday wraps neither forward nor backward across weeks.
  assert.equal(getDayHeading(0, 6), 'MONTAG');
});
