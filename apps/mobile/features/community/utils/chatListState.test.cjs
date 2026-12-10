const assert = require('node:assert/strict');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const {
  MAX_PINNED_CHATS,
  mutedUntilFor,
  isMutedNow,
  mutedUntilLabel,
  canChangeChatState,
  pinLimitReached,
  sortMainList,
  applyChatState,
  belongsToView,
  archiveRowSubtitle,
} = loadModule(require.resolve('./chatListState.js'));

const NOW = new Date(2026, 11, 10, 10, 0).getTime();

test('mute choices: 8 hours, 1 week, forever', () => {
  assert.equal(mutedUntilFor('8h', NOW), new Date(NOW + 8 * 3600_000).toISOString());
  assert.equal(mutedUntilFor('1w', NOW), new Date(NOW + 7 * 24 * 3600_000).toISOString());
  assert.equal(mutedUntilFor('forever', NOW), 'forever');
  assert.equal(mutedUntilFor('2y', NOW), null);
});

test('muted only while the time lies ahead', () => {
  assert.equal(isMutedNow({ mutedUntil: 'infinity' }, NOW), true);
  assert.equal(isMutedNow({ mutedUntil: new Date(NOW + 1000).toISOString(), muted: true }, NOW), true);
  assert.equal(isMutedNow({ mutedUntil: new Date(NOW - 1000).toISOString(), muted: true }, NOW), false);
  assert.equal(isMutedNow({ mutedUntil: null, muted: false }, NOW), false);
  assert.equal(isMutedNow(null, NOW), false);
});

test('timed mute label: time today, weekday and date later, none for forever', () => {
  assert.equal(mutedUntilLabel(new Date(2026, 11, 10, 18, 5).toISOString(), NOW), 'Stumm bis 18:05');
  assert.equal(mutedUntilLabel(new Date(2026, 11, 17, 10, 0).toISOString(), NOW), 'Stumm bis Do., 17.12.');
  assert.equal(mutedUntilLabel('infinity', NOW), null);
  assert.equal(mutedUntilLabel(new Date(NOW - 1).toISOString(), NOW), null);
});

test('requests and removed chats cannot be pinned or archived', () => {
  assert.equal(canChangeChatState({ request: null }), true);
  assert.equal(canChangeChatState({ request: { status: 'accepted', fromMe: false } }), true);
  assert.equal(canChangeChatState({ request: { status: 'pending', fromMe: true } }), false);
  assert.equal(canChangeChatState({ removed: true }), false);
  assert.equal(canChangeChatState(null), false);
});

test('pin limit counts only other pinned chats', () => {
  const list = [{ id: 'a', pinned: true }, { id: 'b', pinned: true }, { id: 'c', pinned: true }, { id: 'd' }];
  assert.equal(MAX_PINNED_CHATS, 3);
  assert.equal(pinLimitReached(list, 'd'), true);
  assert.equal(pinLimitReached(list, 'a'), false);
  assert.equal(pinLimitReached(list.slice(1), 'd'), false);
});

test('pinned chats first (newest pin on top), then by last message', () => {
  const list = [
    { id: 'old', lastMessage: { createdAt: '2026-12-01T10:00:00Z' } },
    { id: 'pinA', pinned: true, pinnedAt: '2026-12-02T10:00:00Z', lastMessage: { createdAt: '2026-11-01T10:00:00Z' } },
    { id: 'new', lastMessage: { createdAt: '2026-12-09T10:00:00Z' } },
    { id: 'pinB', pinned: true, pinnedAt: '2026-12-05T10:00:00Z', lastMessage: { createdAt: '2026-11-02T10:00:00Z' } },
  ];
  assert.deepEqual(sortMainList(list).map((item) => item.id), ['pinB', 'pinA', 'new', 'old']);
});

test('archiving unpins, pinning unarchives, like the backend', () => {
  const pinned = applyChatState({ id: 'a', pinned: false, archived: true }, { pinned: true }, NOW);
  assert.deepEqual([pinned.pinned, pinned.archived, pinned.pinnedAt], [true, false, new Date(NOW).toISOString()]);
  const archived = applyChatState(pinned, { archived: true }, NOW);
  assert.deepEqual([archived.pinned, archived.archived, archived.pinnedAt], [false, true, null]);
  const back = applyChatState(archived, { archived: false }, NOW);
  assert.deepEqual([back.pinned, back.archived], [false, false]);
  assert.equal(belongsToView(archived, 'archived'), true);
  assert.equal(belongsToView(archived, 'main'), false);
  assert.equal(belongsToView(back, 'main'), true);
});

test('archive row subtitle', () => {
  assert.equal(archiveRowSubtitle({ count: 1, unreadChats: 0 }), '1 Chat');
  assert.equal(archiveRowSubtitle({ count: 3, unreadChats: 1 }), '3 Chats · 1 ungelesen');
});
