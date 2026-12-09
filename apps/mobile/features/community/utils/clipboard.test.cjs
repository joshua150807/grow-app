const assert = require('node:assert/strict');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const load = () => loadModule(require.resolve('./clipboard.js'), {
  'react-native': { Platform: { OS: 'ios' } },
  expo: { requireOptionalNativeModule: () => null },
});

test('old builds without the native clipboard module hide "Kopieren"', () => {
  const { canCopy } = load();
  assert.equal(canCopy(() => null), false);
  assert.equal(canCopy(() => { throw new Error('missing'); }), false);
  assert.equal(canCopy(() => ({ setStringAsync() {} })), true);
});

test('copyText does nothing without the native module', async () => {
  const { copyText } = load();
  assert.equal(await copyText('Hallo'), false);
});
