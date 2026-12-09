const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../../community/testUtils/loadModule.cjs');

const { createGrowPointsRefresher } = loadModule(path.resolve(__dirname, './growPointsRefresh.js'));

function fakeClock() {
  let time = 1_000_000;
  const timers = [];
  return {
    now: () => time,
    advance(ms) { time += ms; },
    setTimer: (fn) => { timers.push(fn); return timers.length; },
    clearTimer: (id) => { timers[id - 1] = null; },
    flush() { const pending = timers.splice(0); pending.forEach((fn) => fn && fn()); },
  };
}

test('merges award events that arrive together into one reload', async () => {
  const clock = fakeClock();
  let reloads = 0;
  const refresher = createGrowPointsRefresher({ reload: async () => { reloads += 1; }, ...clock });
  refresher.afterAward();
  refresher.afterAward();
  refresher.afterAward();
  clock.flush();
  await Promise.resolve();
  assert.equal(reloads, 1);
});

test('focus reloads at most once per interval and never while an award reload is pending', async () => {
  const clock = fakeClock();
  let reloads = 0;
  const refresher = createGrowPointsRefresher({ reload: async () => { reloads += 1; }, ...clock, minFocusIntervalMs: 20_000 });
  assert.equal(refresher.onFocus(), true);
  await Promise.resolve();
  clock.advance(5_000);
  assert.equal(refresher.onFocus(), false);
  clock.advance(20_000);
  refresher.afterAward();
  assert.equal(refresher.onFocus(), false);
  clock.flush();
  await Promise.resolve();
  assert.equal(reloads, 2);
});

test('a failing reload does not throw', async () => {
  const clock = fakeClock();
  const refresher = createGrowPointsRefresher({ reload: async () => { throw new Error('offline'); }, ...clock });
  assert.equal(refresher.onFocus(), true);
  await Promise.resolve();
});
