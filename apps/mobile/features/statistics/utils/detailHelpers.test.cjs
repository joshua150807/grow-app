const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../statisticsTestLoader.cjs');

const periodUtils = loadModule(path.resolve(__dirname, 'periodUtils.js'));
const statisticsFormat = loadModule(path.resolve(__dirname, 'statisticsFormat.js'));
const format = loadModule(path.resolve(__dirname, 'detailFormat.js'), { './periodUtils': periodUtils, './statisticsFormat': statisticsFormat });
const bars = loadModule(path.resolve(__dirname, 'chartBars.js'));
const access = loadModule(path.resolve(__dirname, 'detailAccess.js'));

test('formats durations, pace, volume and percentages', () => {
  assert.equal(format.formatDurationMinutes(245), '4 h 05 min');
  assert.equal(format.formatDurationMinutes(35), '35 min');
  assert.equal(format.formatDurationMinutes(null), '0 min');
  assert.equal(format.formatPace(320), '5:20 /km');
  assert.equal(format.formatPace(0), null);
  assert.equal(format.formatVolume(4560), '4.560 kg');
  assert.equal(format.formatVolume(12400), '12,4 t');
  assert.equal(format.formatPercent(67), '67 %');
  assert.equal(format.formatKm(14.25), '14,3 km');
});

test('formats dates and axis labels', () => {
  assert.equal(format.formatDayShort('2026-11-25'), '25. Nov.');
  assert.equal(format.formatDayLong('2026-03-02'), '2. März 2026');
  const week = { start: '2026-11-23' };
  assert.equal(format.formatBucketLabel(week, 'day', 'week'), 'Mo');
  assert.equal(format.formatBucketLabel({ start: '2026-11-29' }, 'day', 'week'), 'So');
  assert.equal(format.formatBucketLabel({ start: '2026-11-07' }, 'day', 'month'), '7');
  assert.equal(format.formatBucketLabel({ start: '2026-03-01' }, 'month', 'year'), 'M');
  assert.equal(format.formatBucketLabel({ start: '2025-01-01' }, 'year', 'all'), '2025');
  assert.equal(format.formatBucketName({ start: '2026-11-01' }, 'month'), 'November 2026');
});

test('labels points origins', () => {
  assert.equal(format.formatPointSource('video_watched'), 'Videos angesehen');
  assert.equal(format.formatPointSource('feedback_sent'), 'Feedback gesendet');
  assert.equal(format.formatPointSource('other'), 'Sonstiges');
  assert.equal(format.formatPointSource('leitfragen_area_completed'), 'Lebensbereich abgeschlossen');
  assert.equal(format.formatPointSource('daily_bonus'), 'Sonstiges');
  assert.equal(format.formatPointSource(null), 'Sonstiges');
});

test('builds chart bars that tell gaps, zeros and future buckets apart', () => {
  const result = bars.buildChartBars([
    { key: 'a', start: '2026-11-30', value: 4 },
    { key: 'b', start: '2026-12-01', value: 0 },
    { key: 'c', start: '2026-11-29', value: null },
    { key: 'd', start: '2026-12-02', value: null },
    { key: 'e', start: '2026-11-28', value: 0.05 },
  ], '2026-12-01');
  assert.deepEqual(result.map((bar) => bar.kind), ['value', 'zero', 'gap', 'future', 'value']);
  assert.equal(result[0].ratio, 1);
  assert.equal(result[4].ratio, 0.04);
  assert.equal(bars.highestBar(result).key, 'a');
  assert.deepEqual(bars.buildChartBars([{ key: 'x', start: '2026-01-01', value: 0 }], '2026-12-01').map((bar) => bar.kind), ['zero']);
  assert.deepEqual(bars.buildChartBars(null, '2026-12-01'), []);
});

test('thins out axis labels for long series', () => {
  assert.equal(bars.labelStep(7), 1);
  assert.equal(bars.labelStep(31), 4);
  const shown = Array.from({ length: 31 }, (_, index) => bars.shouldShowLabel(index, 31)).filter(Boolean).length;
  assert.ok(shown <= 9);
  assert.equal(bars.shouldShowLabel(30, 31), true);
});

test('reads detail data defensively', () => {
  assert.equal(access.asNumber('5'), null);
  assert.equal(access.asNumber(5.5), 5.5);
  assert.equal(access.asCount(-1), 0);
  assert.equal(access.asCount(3.2, 7), 7);
  assert.equal(access.asString('  '), null);
  assert.deepEqual(access.asArray([{ a: 1 }, null, 3]), [{ a: 1 }]);
  assert.deepEqual(access.asArray('x'), []);
  assert.equal(access.asObject([]), null);
});
