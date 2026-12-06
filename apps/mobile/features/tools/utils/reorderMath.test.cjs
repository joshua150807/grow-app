const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.resolve(__dirname, './reorderMath.js'), 'utf8')
  .replace(/export function /g, 'function ')
  .concat('\nmodule.exports = { weaveOpenSubsequence };');
const moduleBox = { exports: {} };
vm.runInNewContext(source, { module: moduleBox, exports: moduleBox.exports });
const { weaveOpenSubsequence } = moduleBox.exports;

test('collection reorder preserves completed membership slots in the stored basis order', () => {
  assert.deepEqual(
    [...weaveOpenSubsequence(['a', 'b', 'c', 'd'], ['d', 'a', 'c'], new Set(['b']))],
    ['d', 'b', 'a', 'c'],
  );
});

test('without completed members the open order is taken as is', () => {
  assert.deepEqual([...weaveOpenSubsequence(['a', 'b', 'c'], ['c', 'a', 'b'], new Set())], ['c', 'a', 'b']);
});
