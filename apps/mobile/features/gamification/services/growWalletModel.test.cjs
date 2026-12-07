const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const { loadModule } = require('../../../test-utils/loadModule.cjs');

const model = loadModule(path.resolve(__dirname, 'growWalletModel.js'));

test('getCoinProgress measures available points against the coin price', () => {
  assert.deepEqual(model.getCoinProgress({ availablePoints: 250, pointsPerCoin: 1000 }),
    { convertibleCoins: 0, ratio: 0.25, pointsToNextCoin: 750 });
  assert.deepEqual(model.getCoinProgress({ availablePoints: 2100, pointsPerCoin: 1000 }),
    { convertibleCoins: 2, ratio: 1, pointsToNextCoin: 0 });
  assert.deepEqual(model.getCoinProgress(null), { convertibleCoins: 0, ratio: 0, pointsToNextCoin: 1000 });
});

test('formatRuleLimit and getConvertErrorMessage', () => {
  assert.equal(model.formatRuleLimit({ dailyPointsLimit: 30, todayPoints: 4 }), 'heute 4 / 30');
  assert.equal(model.formatRuleLimit({ dailyPointsLimit: null }), 'einmalig je Bereich');
  assert.match(model.getConvertErrorMessage({ code: 'INSUFFICIENT_GROW_POINTS' }), /48 Stunden/);
  assert.match(model.getConvertErrorMessage(new Error('x')), /nicht geklappt/);
});
