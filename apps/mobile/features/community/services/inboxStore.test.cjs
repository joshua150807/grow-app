const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

test('stores unread counts and notifies listeners only on change', () => {
  const store = loadModule(path.resolve(__dirname, './inboxStore.js'));
  const seen = [];
  const unsubscribe = store.subscribeInboxUnread((value) => seen.push(value));
  store.setInboxUnreadCount(3);
  store.setInboxUnreadCount(3);
  store.setInboxUnreadCount(-5);
  store.setInboxUnreadCount(Number.NaN);
  unsubscribe();
  store.setInboxUnreadCount(7);
  assert.deepEqual(seen, [3, 0]);
  assert.equal(store.getInboxUnreadCount(), 7);
});

test('broadcasts inbox changes', () => {
  const store = loadModule(path.resolve(__dirname, './inboxStore.js'));
  let calls = 0;
  const unsubscribe = store.subscribeInboxChanged(() => { calls += 1; });
  store.emitInboxChanged();
  unsubscribe();
  store.emitInboxChanged();
  assert.equal(calls, 1);
});
