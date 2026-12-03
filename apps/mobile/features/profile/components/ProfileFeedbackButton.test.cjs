const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const canvas = fs.readFileSync(path.resolve(__dirname, './ProfilePremiumCanvas.jsx'), 'utf8');
const screen = fs.readFileSync(path.resolve(__dirname, '../screens/ProfileScreen.jsx'), 'utf8');

test('feedback button only exists when community replaces the feedback tab', () => {
  assert.match(screen, /onFeedbackPress=\{isCommunityEnabled\(\) \? \(\) => router\.push\('\/feedback'\) : undefined\}/);
  assert.match(canvas, /const showFeedback = typeof onFeedbackPress === 'function';/);
});

test('feedback sits between edit profile and settings, settings moves one row down', () => {
  const edit = canvas.indexOf('label="Profil bearbeiten"');
  const feedback = canvas.indexOf('label="Feedback senden"');
  const settings = canvas.indexOf('label="Einstellungen"');
  assert.ok(edit > -1 && feedback > edit && settings > feedback);
  assert.match(canvas, /top=\{showFeedback \? 1670 \+ ACTION_ROW_STEP : 1670\}/);
  assert.match(canvas, /<ActionArtClone[\s\S]*targetTop=\{ACTION_STRIP_TOP \+ ACTION_ROW_STEP\}/);
});
