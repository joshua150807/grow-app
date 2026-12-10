const assert = require('node:assert/strict');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const {
  applyMessageChanges,
  pushRecentEmoji,
  canEdit,
  canForward,
  canPinIn,
  isPinned,
  pinPreviewText,
  applyEdit,
  summarizeForward,
  mentionSuggestions,
  applyReaction,
  buildReplyTo,
  canInteract,
  myReaction,
  reactionPill,
  replyPreviewText,
} = loadModule(require.resolve('./messageActions.js'), { './chatImages': loadModule(require.resolve('./chatImages.js')) });

test('one reaction per person: add, replace, remove', () => {
  const start = [{ emoji: '❤️', count: 2, mine: false }, { emoji: '😂', count: 1, mine: false }];
  const added = applyReaction(start, '😂');
  assert.equal(added.emoji, '😂');
  assert.deepEqual(added.reactions, [{ emoji: '❤️', count: 2, mine: false }, { emoji: '😂', count: 2, mine: true }]);

  const replaced = applyReaction(added.reactions, '🔥');
  assert.deepEqual(replaced.reactions, [{ emoji: '❤️', count: 2, mine: false }, { emoji: '😂', count: 1, mine: false }, { emoji: '🔥', count: 1, mine: true }]);
  assert.equal(myReaction(replaced.reactions), '🔥');

  const removed = applyReaction(replaced.reactions, '🔥');
  assert.equal(removed.emoji, null);
  assert.deepEqual(removed.reactions, start);
  assert.deepEqual(applyReaction(undefined, '👍').reactions, [{ emoji: '👍', count: 1, mine: true }]);
});

test('reaction pill shows up to three emojis and the total', () => {
  assert.deepEqual(reactionPill([
    { emoji: '❤️', count: 3, mine: false }, { emoji: '😂', count: 2, mine: true }, { emoji: '🔥', count: 1, mine: false }, { emoji: '👍', count: 1, mine: false },
  ]), { emojis: ['❤️', '😂', '🔥'], total: 7, mine: true });
  assert.deepEqual(reactionPill([]), { emojis: [], total: 0, mine: false });
});

test('quote previews', () => {
  assert.equal(replyPreviewText({ kind: 'text', body: 'Noch  eine\nRunde?', deleted: false, available: true }), 'Noch eine Runde?');
  assert.equal(replyPreviewText({ kind: 'text', body: null, deleted: true, available: true }), 'Nachricht gelöscht');
  assert.equal(replyPreviewText({ kind: 'text', body: null, deleted: false, available: false }), 'Nachricht nicht verfügbar');
  assert.equal(replyPreviewText({ kind: 'video_share', body: null, deleted: false, available: true }), 'Seed');
  assert.equal(replyPreviewText({ kind: 'post_share', body: 'Schau mal', deleted: false, available: true }), 'Beitrag · Schau mal');
  assert.equal(replyPreviewText({ kind: 'text', body: 'x'.repeat(200), deleted: false, available: true }).length, 90);
  assert.equal(replyPreviewText(null), '');
});

test('optimistic quote and interaction rules', () => {
  const message = { id: 'm1', status: 'sent', kind: 'video_share', body: null, video: { title: 'Jeder Schritt zählt.' }, sender: { id: 'k', username: 'kevin' } };
  assert.deepEqual(buildReplyTo(message), { id: 'm1', sender: { id: 'k', username: 'kevin' }, kind: 'video_share', body: 'Jeder Schritt zählt.', deleted: false, available: true });
  assert.equal(canInteract(message), true);
  assert.equal(canInteract({ ...message, status: 'pending' }), false);
  assert.equal(canInteract({ ...message, deleted: true }), false);
  assert.equal(canInteract({ ...message, kind: 'system' }), false);
});

test('changes update loaded messages only', () => {
  const current = [{ id: 'a', body: 'A', reactions: [], status: 'sent' }, { id: 'b', body: 'B', reactions: [], status: 'sent' }];
  const next = applyMessageChanges(current, [{ id: 'b', body: null, deleted: true, reactions: [], status: 'sent' }, { id: 'zz', body: 'old page' }]);
  assert.equal(next.length, 2);
  assert.deepEqual(next[1], { id: 'b', body: null, deleted: true, reactions: [], status: 'sent' });
  assert.equal(next[0], current[0]);
  assert.equal(applyMessageChanges(current, [{ id: 'zz' }]), current);
});

test('recent emojis: newest first, unique, capped', () => {
  assert.deepEqual(pushRecentEmoji(['🔥', '😂'], '😂'), ['😂', '🔥']);
  assert.deepEqual(pushRecentEmoji(null, '👍'), ['👍']);
  const many = Array.from({ length: 20 }, (_, i) => String(i));
  assert.equal(pushRecentEmoji(many, '🎉').length, 16);
  assert.deepEqual(pushRecentEmoji(['a'], ''), ['a']);
});

test('edit only own text messages within 15 minutes', () => {
  const now = Date.parse('2026-12-09T10:20:00Z');
  const message = { id: 'm', status: 'sent', kind: 'text', body: 'Hi', sender: { id: 'me' }, createdAt: '2026-12-09 10:06:00.123456+00' };
  assert.equal(canEdit(message, 'me', now), true);
  assert.equal(canEdit({ ...message, createdAt: '2026-12-09T10:04:59Z' }, 'me', now), false);
  assert.equal(canEdit(message, 'other', now), false);
  assert.equal(canEdit({ ...message, kind: 'video_share' }, 'me', now), false);
  assert.equal(canEdit({ ...message, deleted: true }, 'me', now), false);
  assert.equal(canEdit({ ...message, status: 'pending' }, 'me', now), false);
  assert.deepEqual(applyEdit([message], 'm', 'Neu')[0], { ...message, body: 'Neu', edited: true });
});

test('forward and pin rules', () => {
  const base = { id: 'm', status: 'sent', kind: 'text' };
  assert.equal(canForward(base), true);
  assert.equal(canForward({ ...base, kind: 'post_share' }), true);
  assert.equal(canForward({ ...base, kind: 'story_reply' }), false);
  assert.equal(canForward({ ...base, deleted: true }), false);
  assert.equal(canPinIn({ type: 'direct' }), true);
  assert.equal(canPinIn({ type: 'group', myRole: 'member' }), false);
  assert.equal(canPinIn({ type: 'group', myRole: 'admin' }), true);
  assert.equal(canPinIn({ type: 'group', myRole: 'owner', removed: true }), false);
  assert.equal(isPinned({ pinnedMessages: [{ messageId: 'm' }] }, 'm'), true);
  assert.equal(pinPreviewText({ kind: 'video_share', body: null }), 'Seed');
  assert.equal(pinPreviewText({ kind: 'text', body: 'Treffpunkt  am\nPark' }), 'Treffpunkt am Park');
});

test('forward summary', () => {
  assert.deepEqual(summarizeForward([{ ok: true }, { ok: true }]), { tone: 'success', message: 'An 2 Chats weitergeleitet.' });
  assert.equal(summarizeForward([{ ok: true }, { ok: false, errorCode: 'USER_BLOCKED' }]).tone, 'warning');
  assert.deepEqual(summarizeForward([{ ok: false, errorCode: 'USER_BLOCKED' }]), { tone: 'error', code: 'USER_BLOCKED', message: 'Nachricht konnte nicht weitergeleitet werden.' });
});

test('mention suggestions by prefix, at most 5', () => {
  const members = ['kevin', 'Kim', 'josh', 'karl', 'kai', 'kurt', 'kira'].map((username, index) => ({ id: String(index), username }));
  assert.deepEqual(mentionSuggestions(members, 'ki').map((member) => member.username), ['Kim', 'kira']);
  assert.equal(mentionSuggestions(members, '').length, 5);
  assert.deepEqual(mentionSuggestions(members, 'zz'), []);
});
