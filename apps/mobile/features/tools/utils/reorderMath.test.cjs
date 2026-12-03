const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.resolve(__dirname, './reorderMath.js'), 'utf8')
  .replace(/export function /g, 'function ')
  .concat('\nmodule.exports = { moveItem, projectReorderIndex, weaveOpenSubsequence };');
const moduleBox = { exports: {} };
vm.runInNewContext(source, { module: moduleBox, exports: moduleBox.exports });
const { moveItem, projectReorderIndex, weaveOpenSubsequence } = moduleBox.exports;

test('moveItem uses insert/shift semantics and clamps invalid operations', () => {
  assert.deepEqual([...moveItem(['a', 'b', 'c', 'd'], 0, 2)], ['b', 'c', 'a', 'd']);
  assert.deepEqual([...moveItem(['a', 'b', 'c', 'd'], 3, 1)], ['a', 'd', 'b', 'c']);
  const sourceItems = ['a', 'b'];
  assert.equal(moveItem(sourceItems, -1, 1), sourceItems);
  assert.equal(moveItem(sourceItems, 0, 0), sourceItems);
});

test('projectReorderIndex handles top, middle and bottom bounds', () => {
  const layouts = [
    { y: 100, height: 40 },
    { y: 150, height: 60 },
    { y: 220, height: 40 },
  ];
  assert.equal(projectReorderIndex(0, layouts), 0);
  assert.equal(projectReorderIndex(179, layouts), 1);
  assert.equal(projectReorderIndex(999, layouts), 2);
});

test('rapid sequential moves are calculated from the latest order', () => {
  const first = moveItem(['a', 'b', 'c', 'd'], 0, 3);
  const second = moveItem(first, 1, 0);
  assert.deepEqual([...second], ['c', 'b', 'd', 'a']);
});

test('collection reorder preserves completed membership slots in the stored basis order', () => {
  assert.deepEqual(
    [...weaveOpenSubsequence(['a', 'b', 'c', 'd'], ['d', 'a', 'c'], new Set(['b']))],
    ['d', 'b', 'a', 'c'],
  );
});
