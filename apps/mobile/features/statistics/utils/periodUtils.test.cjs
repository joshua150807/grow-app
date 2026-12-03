const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../statisticsTestLoader.cjs');

const utils = loadModule(path.resolve(__dirname, 'periodUtils.js'));
const { shiftAnchor, formatPeriodLabel, canGoBack, canGoForward, localTodayKey, formatShortDate } = utils;

test('moves the anchor by day, week, month and year with month-end clamping', () => {
  assert.equal(shiftAnchor('day', '2026-03-01', -1), '2026-02-28');
  assert.equal(shiftAnchor('day', '2028-03-01', -1), '2028-02-29');
  assert.equal(shiftAnchor('week', '2026-12-29', 1), '2027-01-05');
  assert.equal(shiftAnchor('month', '2026-03-31', -1), '2026-02-28');
  assert.equal(shiftAnchor('month', '2026-01-15', -1), '2025-12-15');
  assert.equal(shiftAnchor('year', '2028-02-29', -1), '2027-02-28');
  assert.equal(shiftAnchor('all', '2026-01-01', -1), '2026-01-01');
});

test('builds German period labels', () => {
  const today = '2026-12-01';
  assert.equal(formatPeriodLabel('day', { start: today, end: today }, today), 'Heute');
  assert.equal(formatPeriodLabel('day', { start: '2026-11-30', end: '2026-11-30' }, today), 'Gestern');
  assert.equal(formatPeriodLabel('day', { start: '2026-11-25', end: '2026-11-25' }, today), 'Mi., 25. November 2026');
  assert.equal(formatPeriodLabel('week', { start: '2026-11-23', end: '2026-11-29' }, today), '23.–29. November 2026');
  assert.equal(formatPeriodLabel('week', { start: '2026-11-30', end: '2026-12-06' }, today), '30. Nov. – 6. Dez. 2026');
  assert.equal(formatPeriodLabel('week', { start: '2026-12-28', end: '2027-01-03' }, today), '28. Dez. 2026 – 3. Jan. 2027');
  assert.equal(formatPeriodLabel('month', { start: '2026-03-01', end: '2026-03-31' }, today), 'März 2026');
  assert.equal(formatPeriodLabel('year', { start: '2026-01-01', end: '2026-12-31' }, today), '2026');
  assert.equal(formatPeriodLabel('all', { start: '2026-03-02', end: today }, today), 'Seit deinem ersten Eintrag');
  assert.equal(formatPeriodLabel('week', null, today), '');
  assert.equal(formatShortDate('2026-03-02'), '2. März 2026');
});

test('limits the arrows to the current period and the first entry', () => {
  assert.equal(canGoForward('week', { is_current: true }), false);
  assert.equal(canGoForward('week', { is_current: false }), true);
  assert.equal(canGoForward('all', { is_current: false }), false);
  assert.equal(canGoBack('week', { start: '2026-11-30' }, '2026-03-02'), true);
  assert.equal(canGoBack('week', { start: '2026-03-02' }, '2026-03-04'), false);
  assert.equal(canGoBack('week', { start: '2026-11-30' }, null), false);
  assert.equal(canGoBack('all', { start: '2026-03-02' }, '2026-01-01'), false);
});

test('uses the local day of the device, not the UTC day', () => {
  assert.equal(localTodayKey(new Date(2026, 11, 1, 0, 30)), '2026-12-01');
  assert.equal(localTodayKey(new Date(2026, 0, 9, 23, 59)), '2026-01-09');
});
