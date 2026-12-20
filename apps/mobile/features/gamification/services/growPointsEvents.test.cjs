const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const { loadModule } = require('../../../test-utils/loadModule.cjs');

const load = () => loadModule(path.resolve(__dirname, 'growPointsEvents.js'));

test('emitGrowPointsAward emits points or hints and isolates broken listeners', () => {
  const events = load();
  const seen = [];
  events.subscribeGrowPointsEvents(() => { throw new Error('broken'); });
  const unsubscribe = events.subscribeGrowPointsEvents((event) => seen.push(event));
  events.emitGrowPointsAward({ awarded: true, points: 3 }, { label: 'Leitfrage' });
  events.emitGrowPointsAward({ awarded: false, points: 0, hint: '  Bitte ausführlicher.  ' });
  events.emitGrowPointsAward({ awarded: false, points: 0 });
  events.emitGrowPointsAward(null);
  assert.deepEqual(seen, [
    { points: 3, label: 'Leitfrage', silent: false },
    { hint: 'Bitte ausführlicher.', silent: false },
  ]);
  unsubscribe();
  events.emitGrowPointsEvent({ points: 1 });
  assert.equal(seen.length, 2);
});

test('requestGrowPointsCheck emits a silent check event only with a reference', () => {
  const events = load();
  const seen = [];
  events.subscribeGrowPointsEvents((event) => seen.push(event));
  events.requestGrowPointsCheck({ refType: 'training_session', refId: 42, label: 'Training' });
  events.requestGrowPointsCheck({ refType: 'training_session' });
  events.requestGrowPointsCheck();
  assert.deepEqual(seen, [{ check: { refType: 'training_session', refId: '42', label: 'Training' }, silent: true }]);
});
