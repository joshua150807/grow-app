const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const { filterSuggestions, sortNewChatResults, newChatSubtitle } = loadModule(path.resolve(__dirname, './newChat.js'));
const format = loadModule(path.resolve(__dirname, './chatFormat.js'), {
  './messageMerge': loadModule(path.resolve(__dirname, './messageMerge.js')),
  './chatImages': loadModule(path.resolve(__dirname, './chatImages.js')),
  './systemEvents': loadModule(path.resolve(__dirname, './systemEvents.js'), { './challengeFormat': loadModule(path.resolve(__dirname, './challengeFormat.js')) }),
  '../../social/utils/storyReactions': loadModule(path.resolve(__dirname, '../../social/utils/storyReactions.js')),
});

test('new chat search lists friends first and people who do not accept messages last (B8)', () => {
  const users = [
    { id: 'closed', username: 'closed', relationship: 'none', canMessage: false },
    { id: 'stranger', username: 'stranger', relationship: 'none', canMessage: true },
    { id: 'friend', username: 'friend', relationship: 'friends', canMessage: true },
    { id: 'pending', username: 'pending', relationship: 'outgoing_pending', canMessage: true },
  ];
  assert.deepEqual(sortNewChatResults(users).map((user) => user.id), ['friend', 'stranger', 'pending', 'closed']);
  assert.equal(newChatSubtitle(users[2]), 'Befreundet');
  assert.equal(newChatSubtitle(users[0]), 'Nimmt keine Nachrichten an');
  assert.equal(newChatSubtitle(users[1]), '@stranger');
  assert.deepEqual(sortNewChatResults(undefined), []);
  const friends = [{ username: 'Kevin' }, { username: 'josh' }];
  assert.deepEqual(filterSuggestions(friends, '@ke'), [{ username: 'Kevin' }]);
  assert.equal(filterSuggestions(friends, '').length, 2);
  assert.deepEqual(filterSuggestions(undefined, 'x'), []);
});

test('own open requests allow a few messages, then explain why the input is off (B8)', () => {
  const chat = (request, canSend = true) => ({ type: 'direct', canSend, peer: { username: 'bravo' }, request });
  const open = { status: 'pending', fromMe: true, remaining: 2 };
  assert.equal(format.getSendDisabledReason(chat(open)), null);
  assert.match(format.getOwnRequestHint(chat(open), 2), /Anfrage gesendet · @bravo sieht deine Nachrichten.*Noch 2 Nachrichten möglich\./);
  assert.match(format.getOwnRequestHint(chat(open), 1), /Noch 1 Nachricht möglich\./);
  assert.match(format.getSendDisabledReason(chat(open), { requestRemaining: 0 }), /weiterschreiben, sobald @bravo deine Anfrage annimmt/);
  assert.equal(format.getOwnRequestHint(chat(open), 0), null);
  assert.match(format.getSendDisabledReason(chat({ ...open, remaining: 0 }, false)), /weiterschreiben/);
  assert.match(format.getSendDisabledReason(chat({ ...open, closed: true }, false)), /@bravo nimmt gerade keine Nachrichten an/);
  // Older backends without "remaining": the S18b text.
  assert.match(format.getSendDisabledReason(chat({ status: 'pending', fromMe: true }, false)), /sobald @bravo sie annimmt/);
  assert.equal(format.getOwnRequestHint(chat({ status: 'accepted', fromMe: true }), 3), null);
});
