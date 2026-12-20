const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../../community/testUtils/loadModule.cjs');

const { shouldResetProfileStackOnBlur } = loadModule(path.resolve(__dirname, './feedbackNavigation.js'));

test('resets the profile stack only when another tab took focus', () => {
  const stack = (focused) => ({ isFocused: () => focused, popToTop() {} });
  assert.equal(shouldResetProfileStackOnBlur(stack(false)), true);
  // Blur inside the profile tab (e.g. a pushed screen) keeps the feedback form.
  assert.equal(shouldResetProfileStackOnBlur(stack(true)), false);
  assert.equal(shouldResetProfileStackOnBlur(null), false);
  assert.equal(shouldResetProfileStackOnBlur({ isFocused: () => false }), false);
});
