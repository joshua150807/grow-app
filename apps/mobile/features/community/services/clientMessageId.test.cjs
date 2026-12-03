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

const { createClientMessageId } = loadModule('./clientMessageId.js');
const BACKEND_PATTERN = /^[A-Za-z0-9:_-]{8,128}$/;

test('uses crypto.randomUUID when available', () => {
  const id = createClientMessageId({ cryptoImpl: { randomUUID: () => '1f0e7c56-3b9e-4c7a-9a55-1df5f7a9c0b1' } });
  assert.equal(id, '1f0e7c56-3b9e-4c7a-9a55-1df5f7a9c0b1');
});

test('falls back to a backend-compatible id without crypto', () => {
  const id = createClientMessageId({ cryptoImpl: null, now: () => 1700000000000, random: () => 0.5, nextCounter: () => 7 });
  assert.match(id, BACKEND_PATTERN);
  assert.ok(id.startsWith('cm-'));
});

test('falls back when randomUUID returns something unusable', () => {
  const id = createClientMessageId({ cryptoImpl: { randomUUID: () => 'bad id!' }, random: () => 0.25 });
  assert.match(id, BACKEND_PATTERN);
  assert.ok(id.startsWith('cm-'));
});

test('fallback ids are unique across calls', () => {
  const ids = new Set();
  for (let index = 0; index < 200; index += 1) {
    ids.add(createClientMessageId({ cryptoImpl: null }));
  }
  assert.equal(ids.size, 200);
});
