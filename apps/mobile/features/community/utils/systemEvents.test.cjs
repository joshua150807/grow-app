const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const { formatSystemEvent } = loadModule(path.resolve(__dirname, './systemEvents.js'));
const me = 'me-id';

test('formats group creation and renames from my and their perspective', () => {
  assert.equal(formatSystemEvent({ type: 'group_created', actor_id: me, actor_username: 'alpha', title: 'Gym' }, me), 'Du hast die Gruppe „Gym“ erstellt.');
  assert.equal(formatSystemEvent({ type: 'group_created', actor_id: 'x', actor_username: 'bravo', title: 'Gym' }, me), '@bravo hat die Gruppe „Gym“ erstellt.');
  assert.equal(formatSystemEvent({ type: 'renamed', actor_id: 'x', actor_username: 'bravo', title: 'Morning' }, me), '@bravo hat die Gruppe in „Morning“ umbenannt.');
});

test('formats member changes with name lists', () => {
  assert.equal(
    formatSystemEvent({ type: 'member_added', actor_id: me, target_ids: ['a', 'b', 'c'], target_usernames: ['a1', 'b1', 'c1'] }, me),
    'Du hast @a1, @b1 und @c1 hinzugefügt.',
  );
  assert.equal(formatSystemEvent({ type: 'member_added', actor_id: 'x', actor_username: 'bravo', target_ids: [me] }, me), '@bravo hat dich hinzugefügt.');
  assert.equal(formatSystemEvent({ type: 'member_removed', actor_id: 'x', actor_username: 'bravo', target_usernames: ['charlie'] }, me), '@bravo hat @charlie entfernt.');
});

test('formats leaving with ownership transfer and deleted accounts', () => {
  assert.equal(formatSystemEvent({ type: 'member_left', actor_id: 'x', actor_username: 'bravo' }, me), '@bravo hat die Gruppe verlassen.');
  assert.equal(
    formatSystemEvent({ type: 'member_left', actor_id: 'x', actor_username: null, new_owner_id: me }, me),
    'Jemand hat die Gruppe verlassen. Du bist jetzt Admin.',
  );
  assert.equal(
    formatSystemEvent({ type: 'member_left', actor_id: 'x', actor_username: 'bravo', new_owner_id: 'y', new_owner_username: 'charlie' }, me),
    '@bravo hat die Gruppe verlassen. @charlie ist jetzt Admin.',
  );
  assert.equal(formatSystemEvent({ type: 'unknown' }, me), 'Gruppe aktualisiert');
  assert.equal(formatSystemEvent(null, me), 'Gruppe aktualisiert');
});

test('B2b: pins and admin roles', () => {
  const me = 'me';
  assert.equal(formatSystemEvent({ type: 'message_pinned', actor_id: 'x', actor_username: 'bravo' }, me), '@bravo hat eine Nachricht angepinnt.');
  assert.equal(formatSystemEvent({ type: 'message_pinned', actor_id: me }, me), 'Du hast eine Nachricht angepinnt.');
  assert.equal(formatSystemEvent({ type: 'admin_added', actor_id: 'x', actor_username: 'alpha', target_ids: [me], target_usernames: ['du'] }, me), '@alpha hat dich zum Admin gemacht.');
  assert.equal(formatSystemEvent({ type: 'admin_removed', actor_id: me, target_ids: ['y'], target_usernames: ['bravo'] }, me), 'Du hast @bravo die Admin-Rolle genommen.');
});
