const assert = require('node:assert/strict');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const { formatDayLabel, startsNewDay, runPosition } = loadModule(require.resolve('./messageDays.js'));

const now = new Date(2026, 11, 9, 16, 34);

test('day labels: today, yesterday, weekday, date', () => {
  assert.equal(formatDayLabel(new Date(2026, 11, 9, 8, 0).toISOString(), now), 'Heute');
  assert.equal(formatDayLabel(new Date(2026, 11, 8, 23, 0).toISOString(), now), 'Gestern');
  assert.equal(formatDayLabel(new Date(2026, 11, 5, 12, 0).toISOString(), now), 'Samstag');
  assert.equal(formatDayLabel(new Date(2026, 10, 20, 12, 0).toISOString(), now), '20. November');
  assert.equal(formatDayLabel(new Date(2025, 10, 20, 12, 0).toISOString(), now), '20. November 2025');
  assert.equal(formatDayLabel(null, now), '');
});

test('separator above the oldest message of each day (inverted list)', () => {
  const messages = [
    { id: 'c', createdAt: new Date(2026, 11, 9, 10).toISOString() },
    { id: 'b', createdAt: new Date(2026, 11, 9, 9).toISOString() },
    { id: 'a', createdAt: new Date(2026, 11, 8, 9).toISOString() },
  ];
  assert.deepEqual(messages.map((_, i) => startsNewDay(messages, i)), [false, true, true]);
});

test('runs group consecutive messages of one sender', () => {
  const at = (h) => new Date(2026, 11, 9, h).toISOString();
  const messages = [
    { id: '4', sender: { id: 'k' }, createdAt: at(12) },
    { id: '3', sender: { id: 'k' }, createdAt: at(11) },
    { id: '2', sender: { id: 'r' }, createdAt: at(10) },
    { id: '1', kind: 'system', createdAt: at(9) },
  ];
  assert.deepEqual(runPosition(messages, 0), { first: false, last: true });
  assert.deepEqual(runPosition(messages, 1), { first: true, last: false });
  assert.deepEqual(runPosition(messages, 2), { first: true, last: true });
});
