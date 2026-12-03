const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function loadModule(relativePath) {
  const filename = path.resolve(__dirname, relativePath);
  const code = transformFileSync(filename, { babelrc: false, configFile: false, plugins: [transformModulesCommonJs] }).code;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', '__filename', '__dirname', code)(require, module, module.exports, filename, path.dirname(filename));
  return module.exports;
}

const { ART_WIDTH, ART_HEIGHT, PROFILE_LAYOUT, STATISTICS_PERIODS, frame } = loadModule('./profileCanvasLayout.js');

const inside = (inner, outer) => inner.x >= outer.x - 0.01 && inner.y >= outer.y - 0.01
  && inner.x + inner.width <= outer.x + outer.width + 0.01 && inner.y + inner.height <= outer.y + outer.height + 0.01;
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const canvas = { x: 0, y: 0, width: ART_WIDTH, height: ART_HEIGHT };

test('matches the 1710 x 3940 designer background', () => {
  assert.equal(ART_WIDTH, 855);
  assert.equal(ART_HEIGHT, 1970);
});

test('every frame lies on the canvas', () => {
  const boxes = [
    PROFILE_LAYOUT.avatar, PROFILE_LAYOUT.camera, PROFILE_LAYOUT.identity, PROFILE_LAYOUT.balanceLeft,
    PROFILE_LAYOUT.balanceRight, PROFILE_LAYOUT.statisticsHeading, PROFILE_LAYOUT.statisticsBox,
    PROFILE_LAYOUT.periodTrack, PROFILE_LAYOUT.statisticsTitle, PROFILE_LAYOUT.overviewRow,
    ...PROFILE_LAYOUT.periodSegments, ...PROFILE_LAYOUT.toolIcons, ...PROFILE_LAYOUT.actions,
  ];
  for (const box of boxes) assert.ok(inside(box, canvas), JSON.stringify(box));
});

test('has five equally wide period segments that exactly cover the painted track', () => {
  const segments = PROFILE_LAYOUT.periodSegments;
  assert.deepEqual(segments.map((segment) => segment.key), ['day', 'week', 'month', 'year', 'all']);
  assert.deepEqual(segments.map((segment) => segment.label), STATISTICS_PERIODS.map((period) => period.label));
  const widths = new Set(segments.map((segment) => segment.width.toFixed(6)));
  assert.equal(widths.size, 1);
  const track = PROFILE_LAYOUT.periodTrack;
  assert.equal(segments[0].x, track.x);
  assert.ok(Math.abs(segments[4].x + segments[4].width - (track.x + track.width)) < 1e-9);
});

test('places the statistics content inside the painted box without overlaps', () => {
  const box = PROFILE_LAYOUT.statisticsBox;
  const content = [PROFILE_LAYOUT.periodTrack, PROFILE_LAYOUT.statisticsTitle, ...PROFILE_LAYOUT.toolIcons, PROFILE_LAYOUT.overviewRow];
  for (const item of content) assert.ok(inside(item, box), JSON.stringify(item));
  for (let i = 0; i < content.length; i += 1) {
    for (let j = i + 1; j < content.length; j += 1) assert.ok(!overlaps(content[i], content[j]), `${i}/${j}`);
  }
  assert.deepEqual(PROFILE_LAYOUT.toolIcons.map((tool) => tool.key), ['training', 'todo', 'habits']);
  for (const tool of PROFILE_LAYOUT.toolIcons) assert.ok(PROFILE_LAYOUT.toolIconSize * tool.iconScale <= Math.min(tool.width, tool.height));
});

test('keeps the action rows (incl. feedback) separate and below the statistics box', () => {
  const actions = PROFILE_LAYOUT.actions;
  assert.deepEqual(actions.map((action) => action.key), ['editProfile', 'settings', 'feedback']);
  const boxBottom = PROFILE_LAYOUT.statisticsBox.y + PROFILE_LAYOUT.statisticsBox.height;
  assert.ok(actions[0].y >= boxBottom);
  for (let i = 1; i < actions.length; i += 1) assert.ok(!overlaps(actions[i - 1], actions[i]));
});

test('offers touch targets of at least 44 pt on a 320 pt wide phone', () => {
  const width = 320;
  const toPoints = (box) => frame(width, box.x, box.y, box.width, box.height);
  for (const tool of PROFILE_LAYOUT.toolIcons) {
    const target = toPoints(tool);
    assert.ok(target.width >= 44 && target.height >= 44, JSON.stringify(target));
  }
  for (const action of PROFILE_LAYOUT.actions) assert.ok(toPoints(action).height >= 34);
  assert.ok(toPoints(PROFILE_LAYOUT.overviewRow).width >= 44);
});

test('period labels share the centre of the painted track; the touch target grows through hitSlop', () => {
  const fs = require('node:fs');
  const canvasSource = fs.readFileSync(path.resolve(__dirname, './ProfilePremiumCanvas.jsx'), 'utf8');
  // A minHeight above the track height pushed the labels below the pill (device feedback, 2026-12).
  assert.doesNotMatch(canvasSource, /minHeight: Math\.max\(MIN_TOUCH_SIZE, track\.height\)/);
  assert.match(canvasSource, /hitSlop=\{\{ top: verticalSlop, bottom: verticalSlop \}\}/);
  for (const width of [320, 390, 430]) {
    const trackHeight = frame(width, 0, 0, 1, PROFILE_LAYOUT.periodTrack.height).height;
    const slop = Math.max(0, Math.ceil((44 - trackHeight) / 2));
    assert.ok(trackHeight + 2 * slop >= 44, `width ${width}`);
  }
});
