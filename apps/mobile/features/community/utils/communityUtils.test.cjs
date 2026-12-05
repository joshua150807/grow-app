const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const errors = loadModule(path.resolve(__dirname, './communityErrors.js'));
const search = loadModule(path.resolve(__dirname, './searchQuery.js'));
const actions = loadModule(path.resolve(__dirname, './relationshipActions.js'));

test('maps API error codes to German messages', () => {
  assert.match(errors.getCommunityErrorMessage({ code: 'RATE_LIMITED' }), /Zu viele Anfragen/);
  assert.match(errors.getCommunityErrorMessage({ code: 'COMMUNITY_SUSPENDED' }), /gesperrt/);
  assert.match(errors.getCommunityErrorMessage({ code: 'UNKNOWN' }), /schiefgelaufen/);
  assert.equal(errors.getCommunityErrorMessage(null, 'Fallback'), 'Fallback');
});

test('detects the community kill switch', () => {
  assert.equal(errors.isCommunityUnavailableError({ status: 404, code: 'NOT_FOUND' }), true);
  assert.equal(errors.isCommunityUnavailableError({ status: 404, code: 'USER_NOT_FOUND' }), false);
});

test('only sends valid search queries', () => {
  assert.equal(search.normalizeSearchQuery('  @Max_1 '), 'max_1');
  assert.equal(search.normalizeSearchQuery('ma'), null);
  assert.equal(search.normalizeSearchQuery('max power'), null);
  assert.equal(search.normalizeSearchQuery('m%x'), null);
  assert.equal(search.normalizeSearchQuery('a'.repeat(31)), null);
  assert.equal(search.normalizeSearchQuery(undefined), null);
});

test('gives search hints', () => {
  assert.match(search.getSearchHint(''), /Suche/);
  assert.match(search.getSearchHint('m'), /Noch 2 Zeichen/);
  assert.match(search.getSearchHint('m x'), /Buchstaben/);
  assert.equal(search.getSearchHint('max'), null);
});

test('maps relationships to actions and applies results', () => {
  assert.equal(actions.getRelationshipAction('none').key, 'add');
  assert.equal(actions.getRelationshipAction('outgoing_pending').key, 'cancel');
  assert.equal(actions.getRelationshipAction('incoming_pending').key, 'accept');
  assert.equal(actions.getRelationshipAction('friends').disabled, true);

  const user = { id: 'u1', relationship: 'none', friendshipId: null };
  assert.deepEqual(actions.applyRelationshipResult(user, 'add', { id: 'f1', status: 'pending' }), {
    id: 'u1', relationship: 'outgoing_pending', friendshipId: 'f1',
  });
  assert.equal(actions.applyRelationshipResult(user, 'add', { id: 'f1', status: 'accepted' }).relationship, 'friends');
  assert.equal(actions.applyRelationshipResult({ ...user, relationship: 'friends', friendshipId: 'f1' }, 'remove').friendshipId, null);
});
