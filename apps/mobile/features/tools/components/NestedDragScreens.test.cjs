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
  ];
  for (const [relativePath, padding] of items) {
    const source = fs.readFileSync(path.resolve(__dirname, relativePath), 'utf8');
    assert.ok(source.includes(`canDrag && isEditing && expandedCardStyle(${padding})`), relativePath);
  }
  // Todo's wrap clips its card, so the wrap grows and the card pads back.
  const todo = fs.readFileSync(path.resolve(__dirname, '../todo/components/TodoItem.jsx'), 'utf8');
  assert.match(todo, /styles\.todoCardWrap, canDrag && isEditing && \{ marginHorizontal: -REORDER_EXPAND \}/);
  assert.match(todo, /canDrag && isEditing && \{ paddingHorizontal: s\(16\) \+ REORDER_EXPAND \}/);
  const affirmations = fs.readFileSync(path.resolve(__dirname, screens[1]), 'utf8');
  assert.match(affirmations, /isEditing && expandedCardStyle\(s\(13\)\)/);
});

test('no screen keeps the old hold-and-release edit shortcut', () => {
  for (const relativePath of screens) {
    const source = fs.readFileSync(path.resolve(__dirname, relativePath), 'utf8');
    assert.doesNotMatch(source, /onHoldRelease/);
  }
});

test('Grow reorder primitive: hold opens edit mode and drags, a tap in edit mode only closes it', () => {
  const source = fs.readFileSync(path.resolve(__dirname, './ReorderableToolScrollView.jsx'), 'utf8');
  assert.match(source, /ScrollViewContainer/);
  assert.match(source, /<NestedReorderableList/);
  assert.match(source, /const drag = useReorderableDrag\(\);/);
  assert.match(source, /delayLongPress: REORDER_HOLD_MS,\s+onLongPress: \(\) => \{\s+onStartEditing\(\);\s+drag\(\);/);
  // The tap override replaces the item's own onPress (checking off / opening) while editing.
  assert.match(source, /\.\.\.\(isEditing \? \{ onPress: onStopEditing \} : null\)/);
  assert.match(source, /renderItem\(\{ item, index, dragProps, isEditing \}\)/);
  assert.match(source, /extraData=\{isEditing\}/);
  assert.match(source, /return \(\) => \{\s*setIsEditing\(false\);/);
  assert.match(source, /if \(from === to\) return;\s+onReorderRef\.current\?\.\(reorderItems\(dataRef\.current, from, to\)\)/);
  assert.doesNotMatch(source, /activateAfterLongPress|LayoutAnimation|setTimeout|onPressOut/);
  // Sideways movement before a lift lets the iOS swipe-back win.
  assert.match(source, /Gesture\.Pan\(\)\.failOffsetX\(\[-SWIPE_BACK_FAIL_OFFSET, SWIPE_BACK_FAIL_OFFSET\]\)/);
  assert.match(source, /panGesture=\{panGesture\}/);
  assert.match(source, /autoscrollSpeedScale=\{AUTOSCROLL_SPEED_SCALE\}/);
  assert.match(source, /const CELL_ANIMATIONS = \{ opacity: 1 \};/);
  assert.match(source, /const LIST_GUTTER = s\(18\);/);
  assert.match(source, /style=\{LIST_STYLE\}\s+contentContainerStyle=\{LIST_CONTENT_STYLE\}/);
});

test('every sortable item applies dragProps after its own onPress so the edit-mode tap wins', () => {
  const checks = [
    ['../habits/components/HabitItem.jsx', /onPress=\{handleToggle\}\s+\{\.\.\.\(canDrag \? dragProps : null\)\}/g, 2],
    ['../habits/components/HabitCollectionItem.jsx', /onPress=\{handlePress\}\s+\{\.\.\.\(canDrag \? dragProps : null\)\}/g, 1],
    ['../goals/components/GoalItem.jsx', /onPress=\{handleToggle\}\s+\{\.\.\.\(canDrag \? dragProps/g, 1],
    ['../todo/components/TodoItem.jsx', /onPress=\{handleToggle\}\s+\{\.\.\.longPress\}/g, 2],
    ['../affirmations/screens/AffirmationsScreen.jsx', /onPress=\{\(\) => toggleRepeatedToday\(item\)\}\s+\{\.\.\.dragProps\}/g, 1],
  ];
  for (const [relativePath, pattern, count] of checks) {
    const source = fs.readFileSync(path.resolve(__dirname, relativePath), 'utf8');
    assert.equal((source.match(pattern) ?? []).length, count, relativePath);
  }
});

// An interrupted hold (tab switch, navigation) could leave the library's native scroll lock on.
test('reorderable scroll view unlocks native scrolling on focus, blur, drop and edit end', () => {
  const src = require('node:fs').readFileSync(require('node:path').resolve(__dirname, './ReorderableToolScrollView.jsx'), 'utf8');
  require('node:assert/strict').match(src, /setNativeProps\?\.\(\{ scrollEnabled: true \}\)/);
  require('node:assert/strict').match(src, /ref=\{scrollRef\}/);
  require('node:assert/strict').match(src, /useFocusEffect\(useCallback\(\(\) => \{\s*unlockScroll\(\);/);
  require('node:assert/strict').doesNotMatch(src, /onDragEnd=\{unlockScroll\}/);
});
