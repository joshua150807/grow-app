const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const people = loadModule(path.resolve(__dirname, './peopleSuggestions.js'));

test('suggestion reason labels prefer mutual friends (B9)', () => {
  assert.equal(people.getSuggestionReasonLabel({ reason: 'mutual_friends', mutualCount: 3 }), '3 gemeinsame Freunde');
  assert.equal(people.getSuggestionReasonLabel({ reason: 'group', mutualCount: 1 }), '1 gemeinsamer Freund');
  assert.equal(people.getSuggestionReasonLabel({ reason: 'follows_you', mutualCount: 0 }), 'Folgt dir');
  assert.equal(people.getSuggestionReasonLabel({ reason: 'group', mutualCount: 0 }), 'Aus deiner Gruppe');
  assert.equal(people.getSuggestionReasonLabel({ reason: 'nearby', mutualCount: 0 }), 'Aus deiner Region');
  assert.equal(people.getSuggestionReasonLabel({ reason: 'new_people' }), 'Neu bei Grow');
  assert.equal(people.getSuggestionReasonLabel({ reason: 'weird' }), 'Neu bei Grow');
});

test('mutual preview reads like Instagram (B9)', () => {
  assert.equal(people.formatMutualPreview({ count: 0, preview: [] }), null);
  assert.equal(people.formatMutualPreview({ count: 1, preview: ['anna'] }), '@anna');
  assert.equal(people.formatMutualPreview({ count: 2, preview: ['anna', 'ben'] }), '@anna und @ben');
  assert.equal(people.formatMutualPreview({ count: 3, preview: ['anna', 'ben'] }), '@anna, @ben und 1 weitere Person');
  assert.equal(people.formatMutualPreview({ count: 7, preview: ['anna', 'ben'] }), '@anna, @ben und 5 weitere');
  assert.equal(people.formatMutualPreview({ count: 4, preview: [] }), '4 gemeinsame Freunde');
  assert.equal(people.formatMutualCount(0), null);
});

test('suggestion list helpers are immutable (B9)', () => {
  const list = [{ user: { id: 'a' }, followStatus: 'none' }, { user: { id: 'b' }, followStatus: 'none' }];
  assert.deepEqual(people.removeSuggestion(list, 'a').map((item) => item.user.id), ['b']);
  const next = people.setSuggestionFollowStatus(list, 'b', 'pending');
  assert.equal(next[1].followStatus, 'pending');
  assert.equal(list[1].followStatus, 'none');
});
