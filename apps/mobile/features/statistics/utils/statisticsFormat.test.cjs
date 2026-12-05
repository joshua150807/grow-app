const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../statisticsTestLoader.cjs');

const f = loadModule(path.resolve(__dirname, 'statisticsFormat.js'));

test('formats tool tiles with units, plurals and German numbers', () => {
  const tool = (id, value, extra = {}) => ({ id, value, total: null, unit: null, ...extra });
  assert.equal(f.formatToolValue(tool('training', 3)), '3 Trainings');
  assert.equal(f.formatToolValue(tool('training', 1)), '1 Training');
  assert.equal(f.formatToolValue(tool('running', 14.2)), '14,2 km');
  assert.equal(f.formatToolValue(tool('todo', 12)), '12 erledigt');
  assert.equal(f.formatToolValue(tool('habits', 10, { total: 12 })), '10 von 12 erfüllt');
  assert.equal(f.formatToolValue(tool('steps', 8420, { unit: 'steps_per_day' })), 'Ø 8.420 Schritte');
  assert.equal(f.formatToolValue(tool('steps', 9120, { unit: 'steps' })), '9.120 Schritte');
  assert.equal(f.formatToolValue(tool('journal', 4)), '4 Journaltage');
  assert.equal(f.formatToolValue(tool('journal', 1)), '1 Journaltag');
  assert.equal(f.formatToolValue(tool('goals', 1)), '1 erreicht');
  assert.equal(f.formatToolValue(tool('goals', 0, { total: 7 })), '7 Ziele gesetzt');
  assert.equal(f.formatToolValue(tool('goals', 0, { total: 1 })), '1 Ziel gesetzt');
  assert.equal(f.formatToolValue(tool('goals', null, { total: 0 })), '0 Ziele gesetzt');
  assert.equal(f.formatToolValue(tool('planner', 3)), '3 geplante Tage');
  assert.equal(f.formatToolValue(tool('notes', 1)), '1 neue Notiz');
  assert.equal(f.formatToolValue(tool('leitfragen', 3), { leitfragenTotal: 9 }), '3 von 9 beantwortet');
});

test('shows "Keine Daten" for missing values instead of 0', () => {
  assert.equal(f.formatToolValue({ id: 'steps', value: null }), 'Keine Daten');
  assert.equal(f.formatToolValue({ id: 'habits', value: 0, total: 0 }), 'Keine Daten');
  assert.equal(f.formatToolValue({ id: 'todo', value: 0 }), '0 erledigt');
  assert.equal(f.formatFeedbackValue({ submitted: null }), 'Keine Daten');
});

test('formats the GROW & Community rows', () => {
  const activity = { current_streak: 5, streak_at_period_end: 2 };
  assert.equal(f.formatActivityValue(activity, true), '5 Tage Streak');
  assert.equal(f.formatActivityValue(activity, false), '2 Tage Streak');
  assert.equal(f.formatActivityValue({ current_streak: 1 }, true), '1 Tag Streak');
  assert.equal(f.formatPointsValue({ balance: 416, earned_in_period: 120 }), '+120 Points');
  assert.equal(f.formatPointsValue({ balance: 1416, earned_in_period: null }), '1.416 Points');
  assert.equal(f.formatFeedValue({ saved: 18 }), '18 gespeichert');
  assert.equal(f.formatFeedbackValue({ submitted: 1 }), '1 Rückmeldung');
});
