const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const screenSource = fs.readFileSync(path.resolve(__dirname, './TodoScreen.jsx'), 'utf8');
const handleSource = fs.readFileSync(
  path.resolve(__dirname, '../../components/DragHandle.jsx'),
  'utf8'
);
const hookSource = fs.readFileSync(path.resolve(__dirname, '../hooks/useTodos.js'), 'utf8');

test('Todo uses one primary react-native-reorderable-list without a nested vertical ScrollView', () => {
  assert.match(screenSource, /from 'react-native-reorderable-list'/);
  assert.equal((screenSource.match(/<ReorderableList/g) ?? []).length, 1);
  assert.doesNotMatch(screenSource, /ReorderableToolScrollView|<ScrollView/);
  assert.match(screenSource, /ListHeaderComponent=/);
  assert.match(screenSource, /ListFooterComponent=/);
});

test('Todo activates only from the shared handle at 200ms with navigation-safe pan delay', () => {
  assert.match(handleSource, /const drag = useReorderableDrag\(\)/);
  assert.match(handleSource, /REORDER_HOLD_MS = 200/);
  assert.match(screenSource, /TODO_PAN_ACTIVATION_MS = 220/);
  assert.match(screenSource, /Gesture\.Pan\(\)\.activateAfterLongPress\(TODO_PAN_ACTIVATION_MS\)/);
  assert.match(handleSource, /onLongPress=\{typeof drag === 'function' \? drag : undefined\}/);
  assert.match(handleSource, /delayLongPress=\{REORDER_HOLD_MS\}/);
});

test('Todo derives insert-shift order from from/to and keeps persistence in the background', () => {
  assert.match(screenSource, /moveItem\(openTodos, from, to\)/);
  assert.match(screenSource, /reorder\(reorderedOpen\)/);
  assert.doesNotMatch(screenSource, /await reorder\(|onReorder=\{async/);
  assert.match(hookSource, /void enqueueReorder\('todos', reorderedOpen\.map\(todo => todo\.id\)\)/);
  assert.match(screenSource, /animationDuration=\{0\}/);
});

test('completed Todos remain non-draggable footer rows', () => {
  const footerSource = screenSource.slice(screenSource.indexOf('ListFooterComponent='));
  assert.match(footerSource, /completedTodos\.map\(todo =>/);
  assert.match(
    footerSource,
    /<TodoItem todo=\{todo\} onToggle=\{toggle\} onDelete=\{remove\} onEdit=\{openEditModal\} \/>/
  );
  assert.doesNotMatch(footerSource, /ReorderableTodoRow|reorderable/);
});
