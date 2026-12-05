const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const slider = fs.readFileSync(path.resolve(__dirname, './VideoRatingSlider.jsx'), 'utf8');

// Recreating the PanResponder mid-drag (any re-render with inline callbacks, e.g. the shared-video
// screen) reset its gesture state: the thumb jumped and ratings got lost. It must only depend on
// `disabled` and read the latest props through a ref.
test('the rating PanResponder is not recreated by changing callbacks or the current rating', () => {
  const memo = slider.slice(slider.indexOf('PanResponder.create'), slider.indexOf('return (\n    <View'));
  assert.match(memo, /\[disabled\],\s*\);/);
  assert.match(slider, /propsRef\.current = \{ currentRating, onRatingSubmit, onRatingClear, onDragStart, onDragEnd \};/);
  assert.match(slider, /propsRef\.current\.onRatingSubmit\(nextRating\.key\)/);
  assert.match(slider, /propsRef\.current\.onRatingClear\(\)/);
});
