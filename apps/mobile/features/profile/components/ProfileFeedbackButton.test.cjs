const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const canvas = fs.readFileSync(path.resolve(__dirname, './ProfilePremiumCanvas.jsx'), 'utf8');
const screen = fs.readFileSync(path.resolve(__dirname, '../screens/ProfileScreen.jsx'), 'utf8');

// The statistics background (designer asset, 2026-12) paints three action boxes. Feedback always uses
// the third one, so it stays reachable when Community replaces the feedback tab (the /feedback route
// stays available as a hidden route).
test('feedback button always opens the feedback route', () => {
  assert.match(screen, /onFeedbackPress=\{\(\) => router\.push\('\/feedback'\)\}/);
  assert.match(canvas, /label="Feedback senden"/);
});

test('feedback sits in the third painted box below edit profile and settings', () => {
  const edit = canvas.indexOf('label="Profil bearbeiten"');
  const settings = canvas.indexOf('label="Einstellungen"');
  const feedback = canvas.indexOf('label="Feedback senden"');
  assert.ok(edit > -1 && settings > edit && feedback > settings);
  assert.match(canvas, /const \[editAction, settingsAction, feedbackAction\] = PROFILE_LAYOUT\.actions;/);
  assert.doesNotMatch(canvas, /ActionArtClone/);
});
