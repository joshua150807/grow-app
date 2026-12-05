const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const canvas = fs.readFileSync(path.resolve(__dirname, './ProfilePremiumCanvas.jsx'), 'utf8');
const screen = fs.readFileSync(path.resolve(__dirname, '../screens/ProfileScreen.jsx'), 'utf8');

// The statistics background (designer asset, 2026-12) paints three action boxes. Feedback always uses
// the third one. It opens inside the profile stack, so there is a back button and iOS swipe-back to
// the profile (the hidden /feedback tab route had neither).
test('feedback button opens the feedback screen inside the profile stack', () => {
  assert.match(screen, /onFeedbackPress=\{\(\) => router\.push\('\/profile\/feedback'\)\}/);
  const route = fs.readFileSync(path.resolve(__dirname, '../../../app/(tabs)/profile/feedback.jsx'), 'utf8');
  assert.match(route, /<FeedbackScreen showBackButton \/>/);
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
