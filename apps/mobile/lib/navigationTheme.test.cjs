const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const { loadModule } = require('../test-utils/loadModule.cjs');

const mobileRoot = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(mobileRoot, relative), 'utf8');

const DefaultTheme = { dark: false, colors: { primary: 'blue', background: 'rgb(242, 242, 242)', card: 'white', text: 'black', border: 'grey', notification: 'red' }, fonts: {} };
const themes = loadModule(path.join(__dirname, 'navigationTheme.js'), {
  'expo-router': { DefaultTheme },
  '../constants/colors': { COLORS: { background: '#050505' } },
});

test('the navigation theme only swaps the light default background for Grow\'s dark one', () => {
  assert.equal(themes.GROW_NAVIGATION_THEME.colors.background, '#050505');
  assert.equal(themes.GROW_NAVIGATION_THEME.colors.text, 'black', 'everything else stays the default');
  assert.equal(themes.TRANSPARENT_NAVIGATION_THEME.colors.background, 'transparent');
  assert.equal(DefaultTheme.colors.background, 'rgb(242, 242, 242)', 'the default theme object is not mutated');
});

// Since SDK 58 every native stack paints its container in the theme background. The Training
// stack is drawn over an image, so its container must be transparent, and the root must not
// fall back to the light default.
test('the root stack uses the dark theme and the Training stack a transparent one', () => {
  const root = read('app/_layout.jsx');
  assert.match(root, /<ThemeProvider value=\{GROW_NAVIGATION_THEME\}>\s*<Stack/);
  const training = read('app/(tabs)/tools/(training)/_layout.jsx');
  assert.match(training, /<ImageBackground[\s\S]*<ThemeProvider value=\{TRANSPARENT_NAVIGATION_THEME\}>\s*<Stack/);
  assert.match(training, /backgroundColor: 'transparent'/);
});
