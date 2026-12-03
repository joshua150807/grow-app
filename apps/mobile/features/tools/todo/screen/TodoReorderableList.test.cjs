const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const screenSource = fs.readFileSync(path.resolve(__dirname, './TodoScreen.jsx'), 'utf8');
const itemSource = fs.readFileSync(path.resolve(__dirname, '../components/TodoItem.jsx'), 'utf8');
const hookSource = fs.readFileSync(path.resolve(__dirname, '../hooks/useTodos.js'), 'utf8');

test('Todo uses the shared reorder scroller like the other tools', () => {
  assert.match(screenSource, /import ReorderableToolScrollView from '\.\.\/\.\.\/components\/ReorderableToolScrollView'/);
  assert.equal((screenSource.match(/<ReorderableToolScrollView/g) ?? []).length, 1);
  assert.doesNotMatch(screenSource, /<ReorderableList|<ScrollView|panGesture|activateAfterLongPress/);
  assert.match(screenSource, /ListHeaderComponent=/);
  assert.match(screenSource, /ListFooterComponent=/);
});

test('open Todos get the drag function and drag state; holding the card starts the drag', () => {
  assert.match(screenSource, /renderItem=\{\(\{ item: todo, dragProps, isDragging \}\) =>/);
  assert.match(screenSource, /dragProps=\{dragProps\}\s+isDragging=\{isDragging\}/);
  assert.match(itemSource, /const canDrag = !todo\.completed && Boolean\(dragProps\);/);
  assert.equal((itemSource.match(/\{\.\.\.longPress\}/g) ?? []).length, 3);
  assert.match(itemSource, /\{canDrag && <DragHandle visible=\{isDragging\} \/>\}/);
});

test('Todo persists the new order in the background', () => {
  assert.match(screenSource, /reorder\(reorderedOpen\)/);
  assert.doesNotMatch(screenSource, /await reorder\(|onReorder=\{async/);
  assert.match(hookSource, /void enqueueReorder\('todos', reorderedOpen\.map\(todo => todo\.id\)\)/);
});

test('completed Todos remain non-draggable footer rows', () => {
  const footerSource = screenSource.slice(screenSource.indexOf('ListFooterComponent='));
  assert.match(footerSource, /completedTodos\.map\(todo =>/);
  assert.match(
    footerSource,
    /<TodoItem todo=\{todo\} onToggle=\{toggle\} onDelete=\{remove\} onEdit=\{openEditModal\} \/>/
  );
  assert.doesNotMatch(footerSource, /dragProps=/);
});
