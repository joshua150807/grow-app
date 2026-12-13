const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const merge = loadModule(path.resolve(__dirname, './messageMerge.js'));
const format = loadModule(path.resolve(__dirname, './chatFormat.js'), {
  './messageMerge': merge,
  './chatImages': loadModule(path.resolve(__dirname, './chatImages.js')),
  './systemEvents': loadModule(path.resolve(__dirname, './systemEvents.js'), { './challengeFormat': loadModule(path.resolve(__dirname, './challengeFormat.js')) }),
  '../../social/utils/storyReactions': loadModule(path.resolve(__dirname, '../../social/utils/storyReactions.js')),
});

function message(id, createdAt, extra = {}) {
  return { id, createdAt, cursor: `c-${id}`, status: 'sent', sender: { id: 'u1' }, ...extra };
}

test('builds microsecond sort keys from postgres and ISO timestamps', () => {
  const pg = merge.messageTimeKey('2026-12-01 10:00:00.123456+00');
  const iso = merge.messageTimeKey('2026-12-01T10:00:00.123456+00:00');
  assert.equal(pg, iso);
  assert.ok(merge.messageTimeKey('2026-12-01 10:00:00.5+00') > merge.messageTimeKey('2026-12-01 10:00:00.123456+00'));
  assert.ok(merge.messageTimeKey('2026-12-01 10:00:00+00') < merge.messageTimeKey('2026-12-01 10:00:00.000001+00'));
  assert.equal(merge.messageTimeKey('2026-12-01 12:00:00+02'), merge.messageTimeKey('2026-12-01 10:00:00+00'));
  assert.equal(merge.messageTimeKey('garbage'), 0);
});

test('merges pages newest first, dedupes by id and keeps ties stable by id', () => {
  const current = [message('b', '2026-12-01 10:00:01+00'), message('a', '2026-12-01 10:00:00+00')];
  const incoming = [message('c', '2026-12-01 10:00:01+00'), message('a', '2026-12-01 10:00:00+00', { body: 'updated' })];
  const merged = merge.mergeMessages(current, incoming);
  assert.deepEqual(merged.map((item) => item.id), ['c', 'b', 'a']);
  assert.equal(merged[2].body, 'updated');
});

test('replaces the optimistic message once the server confirms its client id', () => {
  const optimistic = merge.createOptimisticMessage({ clientMessageId: 'client-1', body: 'Hi', sender: { id: 'me' }, localOrder: 1 });
  const current = [optimistic, message('a', '2026-12-01 10:00:00+00')];
  const confirmed = message('server-1', '2026-12-01 10:00:05+00', { clientMessageId: 'client-1', body: 'Hi' });

  const merged = merge.mergeMessages(current, [confirmed]);
  assert.deepEqual(merged.map((item) => item.id), ['server-1', 'a']);
});

test('keeps unsent messages on top in send order and marks failures', () => {
  const first = merge.createOptimisticMessage({ clientMessageId: 'client-1', body: '1', sender: null, localOrder: 1 });
  const second = merge.createOptimisticMessage({ clientMessageId: 'client-2', body: '2', sender: null, localOrder: 2 });
  const merged = merge.mergeMessages([first, second], [message('a', '2030-01-01 00:00:00+00')]);
  assert.deepEqual(merged.map((item) => item.clientMessageId ?? item.id), ['client-2', 'client-1', 'a']);

  const failed = merge.markMessageStatus(merged, 'client-1', 'failed');
  assert.equal(failed.find((item) => item.clientMessageId === 'client-1').status, 'failed');
  assert.equal(failed.find((item) => item.clientMessageId === 'client-2').status, 'pending');
});

test('filters messages from blocked senders', () => {
  const merged = merge.mergeMessages([], [
    message('a', '2026-12-01 10:00:00+00', { sender: { id: 'blocked' } }),
    message('b', '2026-12-01 10:00:01+00', { sender: { id: 'friend' } }),
  ], { blockedUserIds: new Set(['blocked']) });
  assert.deepEqual(merged.map((item) => item.id), ['b']);
});

test('finds newest and oldest confirmed messages for cursors', () => {
  const optimistic = merge.createOptimisticMessage({ clientMessageId: 'client-1', body: '1', sender: null, localOrder: 1 });
  const list = merge.mergeMessages([optimistic], [message('new', '2026-12-01 10:00:02+00'), message('old', '2026-12-01 10:00:00+00')]);
  assert.equal(merge.newestConfirmedMessage(list).id, 'new');
  assert.equal(merge.oldestConfirmedMessage(list).id, 'old');
  assert.equal(merge.newestConfirmedMessage([optimistic]), null);
});

test('applies soft deletions', () => {
  const list = merge.applyMessageDeletion([message('a', 't', { body: 'secret', video: { available: true } })], 'a');
  assert.equal(list[0].deleted, true);
  assert.equal(list[0].body, null);
  assert.equal(list[0].video.available, false);
});

test('formats conversation titles, previews and times in German', () => {
  const now = new Date(2026, 11, 2, 15, 0, 0);
  const today = new Date(2026, 11, 2, 9, 5, 0).toISOString();
  const yesterday = new Date(2026, 11, 1, 20, 0, 0).toISOString();
  const older = new Date(2026, 10, 20, 8, 0, 0).toISOString();
  assert.equal(format.formatConversationTime(today, now), '09:05');
  assert.equal(format.formatConversationTime(yesterday, now), 'Gestern');
  assert.equal(format.formatConversationTime(older, now), '20.11.');

  assert.equal(format.getConversationTitle({ type: 'direct', peer: { username: 'bravo' } }), '@bravo');
  assert.equal(format.getConversationTitle({ type: 'group', title: 'Gym' }), 'Gym');

  const base = { type: 'direct', lastMessage: { kind: 'text', bodyPreview: 'Hi\nthere', senderId: 'me', deleted: false } };
  assert.equal(format.getLastMessagePreview(base, 'me'), 'Du: Hi there');
  assert.equal(format.getLastMessagePreview({ ...base, lastMessage: { ...base.lastMessage, deleted: true } }, 'me'), 'Nachricht gelöscht');
  assert.equal(format.getLastMessagePreview({ ...base, lastMessage: { ...base.lastMessage, kind: 'video_share', senderId: 'x' } }, 'me'), 'Video geteilt');
  assert.equal(format.getLastMessagePreview({ ...base, lastMessage: { ...base.lastMessage, kind: 'post_share', senderId: 'me' } }, 'me'), 'Du: Beitrag geteilt');
  assert.equal(format.getLastMessagePreview({ ...base, lastMessage: { ...base.lastMessage, kind: 'story_reply', bodyPreview: '🔥', senderId: 'x' } }, 'me'), 'Auf Story reagiert 🔥');
  assert.equal(format.getLastMessagePreview({ ...base, lastMessage: { ...base.lastMessage, kind: 'story_reply', bodyPreview: 'Stark!' } }, 'me'), 'Du: Stark!');
  assert.equal(
    format.getLastMessagePreview({ type: 'group', lastMessage: { kind: 'system', systemEvent: { type: 'renamed', actor_id: 'me', title: 'Gym' } } }, 'me'),
    'Du hast die Gruppe in „Gym“ umbenannt.',
  );
  assert.match(format.getSendDisabledReason({ type: 'direct', canSend: false }), /nicht mehr befreundet/);
  assert.equal(format.getSendDisabledReason({ type: 'direct', canSend: true }), null);
});

test('message requests explain why sending is off (S18b)', () => {
  assert.match(format.getSendDisabledReason({ type: 'direct', canSend: false, peer: { username: 'bravo' }, request: { status: 'pending', fromMe: true } }), /sobald @bravo sie annimmt/);
  assert.match(format.getSendDisabledReason({ type: 'direct', canSend: false, request: { status: 'pending', fromMe: false } }), /Nimm die Anfrage an/);
  assert.equal(format.getSendDisabledReason({ type: 'direct', canSend: true, request: { status: 'accepted', fromMe: false } }), null);
});
