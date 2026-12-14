const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const tray = loadModule(path.resolve(__dirname, './noteTray.js'));
const communityNormalizers = loadModule(path.resolve(__dirname, '../services/communityNormalizers.js'));
const notes = loadModule(path.resolve(__dirname, '../services/noteNormalizers.js'), {
  './communityNormalizers': communityNormalizers,
});

const story = (id, hasUnseen, isOwn = false) => ({ author: { id, username: id, avatarUrl: null }, hasUnseen, isOwn });
const note = (id, createdAt, text = 'Hi') => ({ id: `n-${id}`, user: { id, username: id, avatarUrl: null }, text, createdAt });

test('B7: merges stories and notes in the moments order', () => {
  const entries = tray.mergeTrayEntries(
    [story('me', false, true), story('a', true), story('b', false), story('c', true), story('d', false)],
    [note('b', '2026-12-12T10:00:00Z'), note('e', '2026-12-12T11:00:00Z'), note('c', '2026-12-12T09:00:00Z')],
  );
  assert.deepEqual(entries.map((entry) => entry.key), ['a', 'c', 'e', 'b', 'd']);
  assert.equal(entries[1].note.id, 'n-c');
  assert.equal(entries[2].story, null);
  assert.equal(entries[3].story.author.id, 'b');
  assert.equal(entries[4].note, null);
  assert.deepEqual(tray.mergeTrayEntries(null, null), []);
});

test('B7: note age, remaining time and local hearts', () => {
  const now = Date.parse('2026-12-12T12:00:00Z');
  assert.equal(tray.noteAge('2026-12-12T11:59:40Z', now), 'gerade eben');
  assert.equal(tray.noteAge('2026-12-12T11:35:00Z', now), 'vor 25 Min.');
  assert.equal(tray.noteAge('2026-12-12T07:00:00Z', now), 'vor 5 Std.');
  assert.equal(tray.noteAge(null, now), '');
  assert.equal(tray.noteRemaining('2026-12-13T11:00:00Z', now), 'noch 23 Std.');
  assert.equal(tray.noteRemaining('2026-12-12T12:30:00Z', now), 'noch 30 Min.');
  assert.equal(tray.noteRemaining('2026-12-12T11:00:00Z', now), '');
  const liked = tray.setNoteLiked([note('a'), note('b')], 'n-b', true);
  assert.deepEqual(liked.map((item) => item.likedByMe === true), [false, true]);
});

test('B7: normalizes the note list, own likers and replies', () => {
  const list = notes.normalizeNoteList({
    mine: { id: 'n1', user: { id: 'me', username: 'du' }, text: 'Abendrunde?', created_at: 't', expires_at: 'e', like_count: 2,
      likers: [{ id: 'u2', username: 'bravo', avatar_url: 'https://a' }, { id: 'broken' }] },
    notes: [
      { id: 'n2', user: { id: 'u2', username: 'bravo' }, text: ' Lauf? ', liked_by_me: true },
      { id: 'n3', user: { id: 'u3', username: 'x' }, text: '   ' },
      { id: 'n4', user: null, text: 'x' },
    ],
  });
  assert.equal(list.mine.likeCount, 2);
  assert.deepEqual(list.mine.likers, [{ id: 'u2', username: 'bravo', avatarUrl: 'https://a' }]);
  assert.deepEqual(list.notes.map((item) => [item.id, item.text, item.likedByMe]), [['n2', 'Lauf?', true]]);
  assert.equal(notes.normalizeNoteList({ mine: null, notes: [] }).mine, null);
  assert.throws(() => notes.normalizeNoteList({}));
  assert.deepEqual(notes.normalizeNoteReply({ conversation_id: 'c', message_id: 'm' }), { conversationId: 'c', messageId: 'm' });
  assert.throws(() => notes.normalizeSavedNote({ note: null }));
});
