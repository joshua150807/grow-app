const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const source = fs.readFileSync(path.resolve(__dirname, './DragHandle.jsx'), 'utf8');

test('uses one dedicated six-dot handle with an exact 200ms hold', () => {
  assert.match(source, /REORDER_HOLD_MS = 200/);
  assert.match(source, /delayLongPress=\{REORDER_HOLD_MS\}/);
  assert.match(source, /accessibilityLabel=\{`Zum Sortieren \$\{REORDER_HOLD_MS\} Millisekunden halten`\}/);
  assert.match(source, /Array\.from\(\{ length: 6 \}/);
  assert.match(source, /flexWrap: 'wrap'/);
  assert.match(source, /GestureDetector gesture=\{drag\}/);
  assert.match(source, /onLongPress=\{typeof drag === 'function' \? drag : undefined\}/);
});

test('handle events do not trigger the surrounding card action', () => {
  assert.equal((source.match(/event\.stopPropagation\(\)/g) ?? []).length, 1);
  assert.match(source, /onPress=\{event => event\.stopPropagation\(\)\}/);
});
