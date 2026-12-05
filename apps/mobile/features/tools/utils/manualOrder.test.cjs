const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function load(filename) {
  const code = transformFileSync(filename, { babelrc: false, configFile: false, plugins: [transformModulesCommonJs] }).code;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)(require, module, module.exports);
  return module.exports;
}

const order = load(path.resolve(__dirname, './manualOrder.js'));

test('sorts slotless items first by newest creation and deterministic id, then positions', () => {
  const items = [
    { id: 'positioned', sort_position: 0, created_at: '2026-08-10T12:00:00Z' },
    { id: 'b', sort_position: null, created_at: '2026-08-10T13:00:00Z' },
    { id: 'a', sort_position: null, created_at: '2026-08-10T13:00:00Z' },
    { id: 'older', sort_position: null, created_at: '2026-08-09T13:00:00Z' },
  ];
  assert.deepEqual([...items].sort(order.compareManualOrder).map(item => item.id), ['a', 'b', 'older', 'positioned']);
});

test('keeps completed items below open items while reactivated slotless items lead positioned items', () => {
  const sorted = order.sortOpenThenCompleted([
    { id: 'done', completed: true, sort_position: 0 },
    { id: 'positioned', completed: false, sort_position: 0 },
    { id: 'reactivated', completed: false, sort_position: null, created_at: '2026-08-10T10:00:00Z' },
  ]);
  assert.deepEqual(sorted.map(item => item.id), ['reactivated', 'positioned', 'done']);
});

test('merges mixed habit and collection slots, putting new typed items first', () => {
  const merged = order.mergeHabitTopLevel([
    { type: 'habit', id: 'h1', created_at: '2026-08-01T00:00:00Z' },
    { type: 'collection', id: 'c1', created_at: '2026-08-02T00:00:00Z' },
    { type: 'habit', id: 'new', created_at: '2026-08-10T00:00:00Z' },
  ], [
    { item_type: 'collection', item_id: 'c1', position: 0 },
    { item_type: 'habit', item_id: 'h1', position: 1 },
  ]);
  assert.deepEqual(merged.map(item => `${item.type}:${item.id}`), ['habit:new', 'collection:c1', 'habit:h1']);
});

test('weekday slot sets remain independent', () => {
  const items = [{ type: 'habit', id: 'a' }, { type: 'habit', id: 'b' }];
  const monday = order.mergeHabitTopLevel(items, [
    { item_type: 'habit', item_id: 'a', position: 0 }, { item_type: 'habit', item_id: 'b', position: 1 },
  ]);
  const tuesday = order.mergeHabitTopLevel(items, [
    { item_type: 'habit', item_id: 'b', position: 0 }, { item_type: 'habit', item_id: 'a', position: 1 },
  ]);
  assert.deepEqual(monday.map(item => item.id), ['a', 'b']);
  assert.deepEqual(tuesday.map(item => item.id), ['b', 'a']);
});
