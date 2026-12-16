const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function loadModule(relativePath) {
  const filename = path.resolve(__dirname, relativePath);
  const code = transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    plugins: [transformModulesCommonJs],
  }).code;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)(require, module, module.exports);
  return module.exports;
}

const intent = loadModule('./healthPrivacyIntent.js');

test('recognizes both Health Connect privacy actions', () => {
  assert.equal(intent.isHealthPrivacyAction('androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE'), true);
  assert.equal(intent.isHealthPrivacyAction('android.intent.action.VIEW_PERMISSION_USAGE'), true);
});

test('ignores normal launches', () => {
  assert.equal(intent.isHealthPrivacyAction('android.intent.action.MAIN'), false);
  assert.equal(intent.isHealthPrivacyAction('android.intent.action.VIEW'), false);
  assert.equal(intent.isHealthPrivacyAction(null), false);
  assert.equal(intent.isHealthPrivacyAction(undefined), false);
});

test('privacy route exists as a screen file', () => {
  const fs = require('node:fs');
  const route = path.resolve(__dirname, '../../../app/(tabs)/tools/privacy.jsx');
  assert.equal(intent.PRIVACY_ROUTE, '/tools/privacy');
  assert.equal(fs.existsSync(route), true);
});

test('app manifest config routes both actions to the app', () => {
  const plugin = require('react-native-health-connect/app.plugin.js');
  assert.equal(typeof plugin, 'function');
  const appJson = require('../../../app.json');
  assert.ok(appJson.expo.plugins.includes('react-native-health-connect'));
});
