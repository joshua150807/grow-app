const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const screens = [
  '../goals/screens/GoalsScreen.jsx',
  '../affirmations/screens/AffirmationsScreen.jsx',
  '../habits/screens/HabitScreen.jsx',
];
const todoScreen = '../todo/screen/TodoScreen.jsx';
const collectionScreen = '../habits/screens/HabitCollectionScreen.jsx';

for (const relativePath of screens) {
  test(`${path.basename(relativePath)} uses the Grow-owned primary reorder scroller`, () => {
    const source = fs.readFileSync(path.resolve(__dirname, relativePath), 'utf8');
    assert.match(source, /import ReorderableToolScrollView from/);
    assert.equal((source.match(/<ReorderableToolScrollView/g) ?? []).length, 1);
    assert.doesNotMatch(source, /react-native-draggable-flatlist|DraggableFlatList|Nestable/);
    assert.doesNotMatch(source, /pointerEvents=\{.*reorder|savingReorder|gestureEnabled:\s*false/);
    assert.match(source, /ListHeaderComponent=/);
    assert.match(source, /onReorder=/);
  });
}

test('Todo, Goals and Habits keep completed items and lower actions in the list footer', () => {
  for (const relativePath of [todoScreen, screens[0], screens[2]]) {
    const source = fs.readFileSync(path.resolve(__dirname, relativePath), 'utf8');
    assert.match(source, /ListFooterComponent=/);
    assert.match(source, /completed/);
    assert.match(source, /addButton/);
    assert.doesNotMatch(source, /<ScrollView/);
  }
});

test('Affirmations has no outer page ScrollView but keeps modal-local ScrollViews', () => {
  const source = fs.readFileSync(
    path.resolve(__dirname, '../affirmations/screens/AffirmationsScreen.jsx'),
    'utf8'
  );
  const mainPage = source.slice(0, source.indexOf('<Modal'));
  assert.doesNotMatch(mainPage, /<ScrollView/);
  assert.match(source, /<ScrollView[\s\S]*styles\.modalInnerScroll/);
  assert.match(source, /<ScrollView[\s\S]*horizontal[\s\S]*styles\.suggestionsScroll/);
  assert.match(source, /<ScrollView[\s\S]*contentContainerStyle=\{styles\.helpContent\}/);
});

test('Habit collection detail uses the same handle-only scroller with completed members in its footer', () => {
  const source = fs.readFileSync(path.resolve(__dirname, collectionScreen), 'utf8');
  assert.match(source, /<ReorderableToolScrollView/);
  assert.match(source, /data=\{!collectionLoading \? openMemberHabits : \[\]\}/);
  assert.match(source, /onReorder=\{items => reorderMembers\(items, allCompletedIds\)\}/);
  assert.match(source, /ListFooterComponent=\{completedMemberHabits\.length/);
  assert.doesNotMatch(source, /react-native-draggable-flatlist|DraggableFlatList|Nestable/);
});

test('Grow reorder primitive uses a handle-scoped delayed Pan and releases before persistence', () => {
  const source = fs.readFileSync(path.resolve(__dirname, './ReorderableToolScrollView.jsx'), 'utf8');
  assert.match(source, /import \{ REORDER_HOLD_MS \} from '\.\/DragHandle'/);
  assert.match(source, /Gesture\.Pan\(\)/);
  assert.match(source, /\.activateAfterLongPress\(REORDER_HOLD_MS\)/);
  assert.match(source, /\.onUpdate\(event =>/);
  assert.doesNotMatch(source, /Gesture\.LongPress\(\)/);
  assert.match(source, /\.simultaneousWithExternalGesture\(scrollGesture\)/);
  assert.match(source, /activeRef\.current = null;[\s\S]*setActiveKey\(null\);[\s\S]*onReorder\?\.\(finalData\)/);
  assert.doesNotMatch(source, /setTimeout|pointerEvents="none"[^\n]*container/);
});
