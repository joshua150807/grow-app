const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const screens = [
  '../goals/screens/GoalsScreen.jsx',
  '../affirmations/screens/AffirmationsScreen.jsx',
  '../habits/screens/HabitScreen.jsx',
  '../todo/screen/TodoScreen.jsx',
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

test('Habit collection detail uses the same scroller with completed members in its footer', () => {
  const source = fs.readFileSync(path.resolve(__dirname, collectionScreen), 'utf8');
  assert.match(source, /<ReorderableToolScrollView/);
  assert.match(source, /data=\{!collectionLoading \? openMemberHabits : \[\]\}/);
  assert.match(source, /onReorder=\{items => reorderMembers\(items, allCompletedIds\)\}/);
  assert.match(source, /ListFooterComponent=\{completedMemberHabits\.length/);
  assert.doesNotMatch(source, /react-native-draggable-flatlist|DraggableFlatList|Nestable/);
});

test('every sortable card grows outward only while its list is in drag mode', () => {
  const items = [
    ['../habits/components/HabitItem.jsx', 's(14)'],
    ['../habits/components/HabitCollectionItem.jsx', 's(14)'],
    ['../goals/components/GoalItem.jsx', 's(14)'],
    ['../todo/components/TodoItem.jsx', 's(16)'],
  ];
  for (const [relativePath, padding] of items) {
    const source = fs.readFileSync(path.resolve(__dirname, relativePath), 'utf8');
    assert.ok(source.includes(`canDrag && isDragging && expandedCardStyle(${padding})`), relativePath);
  }
  const affirmations = fs.readFileSync(path.resolve(__dirname, screens[1]), 'utf8');
  assert.match(affirmations, /isDragging && expandedCardStyle\(s\(13\)\)/);
});

test('Goals and Affirmations keep hold-and-release to edit next to hold-and-drag to move', () => {
  for (const relativePath of [screens[0], screens[1]]) {
    const source = fs.readFileSync(path.resolve(__dirname, relativePath), 'utf8');
    assert.match(source, /onHoldRelease=\{openEditModal\}/);
  }
});

test('Grow reorder primitive starts dragging from a long press on the whole row via the library', () => {
  const source = fs.readFileSync(path.resolve(__dirname, './ReorderableToolScrollView.jsx'), 'utf8');
  assert.match(source, /ScrollViewContainer/);
  assert.match(source, /<NestedReorderableList/);
  assert.match(source, /const drag = useReorderableDrag\(\);/);
  assert.match(source, /delayLongPress: REORDER_HOLD_MS,\s+onLongPress: \(\) => \{\s+onHoldStart\(index\);\s+drag\(\);/);
  assert.match(source, /onPressOut: \(\) => onHoldEnd\(index\)/);
  assert.match(source, /renderItem\(\{ item, index, dragProps, isDragging \}\)/);
  assert.match(source, /extraData=\{isDragging\}/);
  // Library callbacks run on the UI thread and must be worklets.
  for (const name of ['handleDragStart', 'handleIndexChange', 'handleDragEnd']) {
    assert.match(source, new RegExp(`const ${name} = useCallback\\([^)]*\\) => \\{\\s+'worklet';`));
  }
  assert.match(source, /if \(from === to\) return;\s+onReorderRef\.current\?\.\(reorderItems\(dataRef\.current, from, to\)\)/);
  assert.match(source, /if \(from === to && !movedRef\.current\)/);
  // A hold without a reported drag ends after the finger lifts, so the grips never get stuck.
  assert.match(source, /if \(holdRef\.current === hold && !hold\.dragReported\) finishHold\(hold\.index, hold\.index\)/);
  assert.doesNotMatch(source, /Gesture\.Pan|activateAfterLongPress|LayoutAnimation/);
  assert.match(source, /autoscrollSpeedScale=\{AUTOSCROLL_SPEED_SCALE\}/);
  assert.match(source, /const CELL_ANIMATIONS = \{ opacity: 1 \};/);
  // Room so expanded and scaled cards are not clipped at the list's sides.
  assert.match(source, /const LIST_GUTTER = s\(18\);/);
  assert.match(source, /style=\{LIST_STYLE\}\s+contentContainerStyle=\{LIST_CONTENT_STYLE\}/);
});
