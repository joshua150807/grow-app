process.env.TZ = 'Europe/Berlin';
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../../statistics/statisticsTestLoader.cjs');

const { buildBackfillRanges, shouldRunBackfill, selectStepUpdates, localDateKey } = loadModule(path.resolve(__dirname, 'stepBackfill.js'));

test('builds the last 7 completed local days, yesterday first', () => {
  const ranges = buildBackfillRanges(new Date(2026, 11, 3, 0, 15));
  assert.equal(ranges.length, 7);
  assert.deepEqual(ranges.map((range) => range.dateKey), [
    '2026-12-02', '2026-12-01', '2026-11-30', '2026-11-29', '2026-11-28', '2026-11-27', '2026-11-26',
  ]);
  assert.equal(ranges[0].end.getTime(), new Date(2026, 11, 3).getTime());
  assert.equal(ranges[0].end.getTime() - ranges[0].start.getTime(), 24 * 3600_000);
});

test('keeps 23- and 25-hour days around daylight saving changes', () => {
  const spring = buildBackfillRanges(new Date(2026, 2, 30, 12), 1)[0];
  assert.equal(spring.dateKey, '2026-03-29');
  assert.equal(spring.end - spring.start, 23 * 3600_000);
  const autumn = buildBackfillRanges(new Date(2026, 9, 26, 12), 1)[0];
  assert.equal(autumn.dateKey, '2026-10-25');
  assert.equal(autumn.end - autumn.start, 25 * 3600_000);
});

test('runs at most once per local day', () => {
  assert.equal(shouldRunBackfill(null, '2026-12-03'), true);
  assert.equal(shouldRunBackfill('2026-12-02', '2026-12-03'), true);
  assert.equal(shouldRunBackfill('2026-12-03', '2026-12-03'), false);
  assert.equal(localDateKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('only writes measured days that are higher than the stored value', () => {
  const updates = selectStepUpdates(
    [
      { dateKey: '2026-12-02', steps: 9500 },
      { dateKey: '2026-12-01', steps: 4000 },
      { dateKey: '2026-11-30', steps: 0 },
      { dateKey: '2026-11-29', steps: 7000 },
      { dateKey: '2026-11-28', steps: 12.5 },
    ],
    [{ date: '2026-12-02', steps: 3100 }, { date: '2026-12-01', steps: 8000 }],
  );
  assert.deepEqual(updates, [{ date: '2026-12-02', steps: 9500 }, { date: '2026-11-29', steps: 7000 }]);
  assert.deepEqual(selectStepUpdates(null, null), []);
});
