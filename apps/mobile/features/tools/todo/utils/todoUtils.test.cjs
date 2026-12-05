const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function load(filename) {
  const code = transformFileSync(filename, { babelrc: false, configFile: false, plugins: [transformModulesCommonJs] }).code;
  const module = { exports: {} };
  const localRequire = specifier => (specifier.startsWith('.')
    ? load(require.resolve(path.resolve(path.dirname(filename), specifier)))
    : require(specifier));
  new Function('require', 'module', 'exports', code)(localRequire, module, module.exports);
  return module.exports;
}

const { sortTodos } = load(path.resolve(__dirname, './todoUtils.js'));
const ids = items => items.map(item => item.id);

test('without manual positions todos are ordered by soonest due date, undated last', () => {
  const sorted = sortTodos([
    { id: 'undated-old', completed: false, sort_position: null, created_at: '2026-12-01T10:00:00Z' },
    { id: 'due-later', completed: false, sort_position: null, due_at: '2026-12-10T10:00:00Z' },
    { id: 'undated-new', completed: false, sort_position: null, created_at: '2026-12-02T10:00:00Z' },
    { id: 'due-soon', completed: false, sort_position: null, due_at: '2026-12-04T10:00:00Z' },
  ]);
  assert.deepEqual(ids(sorted), ['due-soon', 'due-later', 'undated-new', 'undated-old']);
});

test('manually positioned todos keep their order, unplaced todos come first by due date', () => {
  const sorted = sortTodos([
    { id: 'placed-1', completed: false, sort_position: 1, due_at: '2026-12-04T10:00:00Z' },
    { id: 'placed-0', completed: false, sort_position: 0, due_at: '2026-12-20T10:00:00Z' },
    { id: 'new-undated', completed: false, sort_position: null, created_at: '2026-12-03T10:00:00Z' },
    { id: 'new-due', completed: false, sort_position: null, due_at: '2026-12-30T10:00:00Z' },
  ]);
  assert.deepEqual(ids(sorted), ['new-due', 'new-undated', 'placed-0', 'placed-1']);
});

test('completed todos stay below all open todos', () => {
  const sorted = sortTodos([
    { id: 'done', completed: true, sort_position: null, due_at: '2026-12-01T10:00:00Z' },
    { id: 'open', completed: false, sort_position: null, due_at: '2026-12-31T10:00:00Z' },
  ]);
  assert.deepEqual(ids(sorted), ['open', 'done']);
});
