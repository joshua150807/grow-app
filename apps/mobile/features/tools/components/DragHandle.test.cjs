const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const source = fs.readFileSync(path.resolve(__dirname, './DragHandle.jsx'), 'utf8');

test('the hold before an item sticks to the finger is 300ms', () => {
  assert.match(source, /export const REORDER_HOLD_MS = 300;/);
});

test('the grip is three rows of two dots', () => {
  assert.match(source, /const ROWS = \[0, 1, 2\];/);
  const row = source.slice(source.indexOf('ROWS.map'), source.indexOf('))}', source.indexOf('ROWS.map')));
  assert.equal((row.match(/<View style=\{styles\.dot\} \/>/g) ?? []).length, 2);
  assert.match(source, /row: \{\s+flexDirection: 'row'/);
  assert.doesNotMatch(source, /flexWrap/);
});

test('the grip is purely visual, only rendered while dragging and takes no space in the card', () => {
  assert.match(source, /export function DragHandle\(\{ visible = false \}\)/);
  assert.match(source, /if \(!visible\) return null;/);
  assert.match(source, /pointerEvents="none"/);
  assert.match(source, /handle: \{\s+position: 'absolute',/);
  assert.doesNotMatch(source, /minHeight|width: s\(30\)/);
  assert.doesNotMatch(source, /onLongPress|GestureDetector|useReorderableDrag|Pressable/);
});

test('cards grow outward in drag mode without moving or resizing their content', () => {
  assert.match(source, /export const REORDER_EXPAND = s\(10\);/);
  assert.match(source, /marginHorizontal: -REORDER_EXPAND,\s+paddingHorizontal: basePaddingHorizontal \+ REORDER_EXPAND,/);
});
