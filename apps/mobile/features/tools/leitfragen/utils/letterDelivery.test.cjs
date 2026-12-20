const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const { loadModule } = require('../../../../test-utils/loadModule.cjs');

const delivery = loadModule(path.resolve(__dirname, 'letterDelivery.js'));

const now = new Date(2026, 11, 14, 22, 30); // 14.12.2026, 22:30

test('presets land at 9:00 on the same day of a later month', () => {
  assert.deepEqual(delivery.getDeliveryDate('3m', null, now), new Date(2027, 2, 14, 9, 0));
  assert.deepEqual(delivery.getDeliveryDate('6m', null, now), new Date(2027, 5, 14, 9, 0));
  assert.deepEqual(delivery.getDeliveryDate('1y', null, now), new Date(2027, 11, 14, 9, 0));
});

test('the day is clamped to the end of a shorter month', () => {
  assert.deepEqual(delivery.addMonthsAtDeliveryHour(new Date(2026, 10, 30, 12), 3), new Date(2027, 1, 28, 9, 0));
  assert.deepEqual(delivery.addMonthsAtDeliveryHour(new Date(2027, 7, 31, 12), 6), new Date(2028, 1, 29, 9, 0));
});

test('a custom date must lie between tomorrow and five years from now', () => {
  assert.deepEqual(delivery.getDeliveryDate('custom', new Date(2026, 11, 15, 18), now), new Date(2026, 11, 15, 9, 0));
  assert.equal(delivery.getDeliveryDate('custom', new Date(2026, 11, 14, 23), now), null);
  assert.deepEqual(delivery.getDeliveryDate('custom', new Date(2031, 11, 14), now), new Date(2031, 11, 14, 9, 0));
  assert.equal(delivery.getDeliveryDate('custom', new Date(2031, 11, 15), now), null);
  assert.equal(delivery.getDeliveryDate('custom', null, now), null);
  assert.equal(delivery.getDeliveryDate('unknown', null, now), null);
});

test('earliest custom date is tomorrow at 9:00', () => {
  assert.deepEqual(delivery.getEarliestCustomDate(new Date(2026, 11, 31, 23, 59)), new Date(2027, 0, 1, 9, 0));
});
