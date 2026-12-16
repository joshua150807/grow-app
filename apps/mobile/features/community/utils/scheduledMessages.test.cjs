const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const model = loadModule(path.resolve(__dirname, './scheduledMessages.js'));

test('offers only presets that are still in the future', () => {
  const morning = new Date(2026, 11, 7, 9, 0);
  assert.deepEqual(model.getSchedulePresets(morning).map((preset) => preset.key), ['in1h', 'tonight', 'tomorrowMorning', 'tomorrowEvening']);
  const lateEvening = new Date(2026, 11, 7, 21, 30);
  assert.deepEqual(model.getSchedulePresets(lateEvening).map((preset) => preset.key), ['in1h', 'tomorrowMorning', 'tomorrowEvening']);
});

test('validates the backend window of one minute to one year', () => {
  const now = new Date(2026, 11, 7, 9, 0);
  assert.equal(model.isValidScheduleDate(new Date(now.getTime() + 30_000), now), false);
  assert.equal(model.isValidScheduleDate(new Date(now.getTime() + 120_000), now), true);
  assert.equal(model.isValidScheduleDate(new Date(2028, 0, 1), now), false);
  assert.equal(model.isValidScheduleDate(new Date('nope'), now), false);
});

test('formats send times relative to today', () => {
  const now = new Date(2026, 11, 7, 9, 0);
  assert.equal(model.formatScheduleTime(new Date(2026, 11, 7, 20, 0), now), 'Heute, 20:00');
  assert.equal(model.formatScheduleTime(new Date(2026, 11, 8, 8, 5), now), 'Morgen, 08:05');
  assert.equal(model.formatScheduleTime(new Date(2026, 11, 24, 18, 0), now), '24.12., 18:00');
  assert.equal(model.formatScheduleTime(new Date(2027, 0, 2, 18, 0), now), '02.01.2027, 18:00');
});

test('the custom picker starts at a full hour at least half an hour ahead', () => {
  const date = model.getDefaultCustomScheduleDate(new Date(2026, 11, 7, 9, 45));
  assert.equal(date.getHours(), 11);
  assert.equal(date.getMinutes(), 0);
});
