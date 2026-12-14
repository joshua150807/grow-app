const assert = require('node:assert/strict');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const {
  createThrottle,
  formatActivity,
  isActiveNow,
  messageReceipt,
  newestOwnMessageId,
} = loadModule(require.resolve('./chatStatus.js'), {
  './messageMerge': loadModule(require.resolve('./messageMerge.js')),
});

const NOW = Date.parse('2026-12-09T12:00:00.000Z');
const ago = (ms) => new Date(NOW - ms).toISOString();

test('activity text follows the B1 steps', () => {
  assert.deepEqual(formatActivity(ago(30_000), NOW), { text: 'Gerade aktiv', online: true });
  assert.deepEqual(formatActivity(ago(120_000), NOW), { text: 'Gerade aktiv', online: true });
  assert.deepEqual(formatActivity(ago(12 * 60_000), NOW), { text: 'Vor 12 Min. aktiv', online: false });
  assert.deepEqual(formatActivity(ago(3 * 3_600_000 + 5), NOW), { text: 'Vor 3 Std. aktiv', online: false });
  assert.deepEqual(formatActivity(ago(25 * 3_600_000), NOW), { text: null, online: false });
  assert.deepEqual(formatActivity(null, NOW), { text: null, online: false });
  assert.equal(isActiveNow(ago(10_000), NOW), true);
  // A clock slightly ahead on the server still reads "Gerade aktiv".
  assert.equal(formatActivity(new Date(NOW + 5_000).toISOString(), NOW).text, 'Gerade aktiv');
});

test('receipts compare microsecond message times with the read state', () => {
  const message = { id: 'm', status: 'sent', kind: 'text', createdAt: '2026-12-09 10:00:00.123456+00' };
  assert.equal(messageReceipt(message, null), 'sent');
  assert.equal(messageReceipt(message, '2026-12-09T10:00:00.124Z'), 'read');
  assert.equal(messageReceipt(message, '2026-12-09T10:00:00.123Z'), 'sent');
  assert.equal(messageReceipt({ ...message, status: 'pending' }, '2026-12-09T11:00:00.000Z'), null);
  assert.equal(messageReceipt({ ...message, deleted: true }, '2026-12-09T11:00:00.000Z'), null);
  assert.equal(messageReceipt({ ...message, kind: 'system' }, '2026-12-09T11:00:00.000Z'), null);
});

test('"Gelesen" only belongs to the newest message when it is mine', () => {
  const mine = { id: 'a', status: 'sent', kind: 'text', sender: { id: 'me' } };
  const theirs = { id: 'b', status: 'sent', kind: 'text', sender: { id: 'kevin' } };
  const pending = { id: 'p', status: 'pending', kind: 'text', sender: { id: 'me' } };
  assert.equal(newestOwnMessageId([pending, mine, theirs], 'me'), 'a');
  assert.equal(newestOwnMessageId([theirs, mine], 'me'), null);
  assert.equal(newestOwnMessageId([{ id: 's', status: 'sent', kind: 'system' }, mine], 'me'), 'a');
  assert.equal(newestOwnMessageId([], 'me'), null);
  assert.equal(newestOwnMessageId([mine], null), null);
});

test('typing signals are throttled to one every 3 s', () => {
  let clock = 0;
  const throttle = createThrottle(3_000, () => clock);
  assert.equal(throttle.shouldSend(), true);
  clock = 1_000;
  assert.equal(throttle.shouldSend(), false);
  clock = 3_000;
  assert.equal(throttle.shouldSend(), true);
  clock = 3_500;
  throttle.reset();
  assert.equal(throttle.shouldSend(), true);
});
