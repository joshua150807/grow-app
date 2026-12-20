const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const challengeFormat = loadModule(path.resolve(__dirname, './challengeFormat.js'));
const { formatSystemEvent, getSystemEventChallengeId } = loadModule(path.resolve(__dirname, './systemEvents.js'), { './challengeFormat': challengeFormat });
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

test('formats challenge chat messages (C3)', () => {
  const base = { challenge_id: 'c1', challenge_title: '10k Woche', metric: 'steps', goal_type: 'daily', target: 10000 };
  assert.equal(formatSystemEvent({ ...base, type: 'challenge_linked', actor_id: 'x', days: 7 }, me), 'Chat zur Challenge „10k Woche“: 10.000 Schritte pro Tag, 7 Tage.');
  assert.equal(formatSystemEvent({ ...base, type: 'challenge_joined', actor_id: 'x', actor_username: 'anna' }, me), '@anna macht bei der Challenge mit.');
  assert.equal(formatSystemEvent({ ...base, type: 'challenge_joined', actor_id: me, actor_username: 'me' }, me), 'Du machst bei der Challenge mit.');
  assert.equal(formatSystemEvent({ ...base, type: 'challenge_started' }, me), '🏁 Die Challenge „10k Woche“ startet heute. Viel Erfolg!');
  assert.equal(formatSystemEvent({ ...base, type: 'challenge_goal', actor_id: 'x', actor_username: 'ben' }, me), '🎉 @ben hat das Ziel erreicht!');
  assert.equal(formatSystemEvent({ ...base, type: 'challenge_goal', actor_id: me }, me), '🎉 Du hast das Ziel erreicht!');
  assert.equal(formatSystemEvent({ ...base, type: 'challenge_summary', met_usernames: ['anna', 'ben'], open_count: 1 }, me),
    '📊 Tagesstand: Heute geschafft: @anna und @ben. Noch offen: 1.');
  assert.equal(formatSystemEvent({ ...base, type: 'challenge_summary', met_usernames: ['anna'], open_count: 0 }, me),
    '📊 Tagesstand: Heute geschafft: @anna. Alle haben es geschafft! 💪');
  assert.equal(formatSystemEvent({ ...base, type: 'challenge_summary', met_usernames: [], open_count: 3 }, me),
    '📊 Tagesstand: Heute hat es noch niemand geschafft. Noch offen: 3.');
  assert.equal(formatSystemEvent({ ...base, type: 'challenge_summary', standings: [{ username: 'ben', percent: 90 }, { username: 'anna', percent: 61.6 }] }, me),
    '📊 Tagesstand: @ben 90 % · @anna 62 %');
  assert.equal(formatSystemEvent({ ...base, type: 'challenge_ended', completed_usernames: ['anna'] }, me), '🏁 „10k Woche“ ist vorbei. Geschafft: @anna.');
  assert.equal(formatSystemEvent({ ...base, type: 'challenge_ended', completed_usernames: [] }, me), '🏁 „10k Woche“ ist vorbei. Diesmal hat niemand das Ziel erreicht.');
  assert.equal(getSystemEventChallengeId({ ...base, type: 'challenge_goal' }), 'c1');
});

test('formats challenge results and cancellations (C4)', () => {
  const base = { challenge_id: 'c1', challenge_title: '10k Woche' };
  assert.equal(
    formatSystemEvent({ ...base, type: 'challenge_ended', completed_usernames: ['anna'], podium: [{ username: 'anna', rank: 1 }, { username: 'ben', rank: 2 }, { username: 'carl', rank: 2 }] }, me),
    '🏁 „10k Woche“ ist vorbei. Geschafft: @anna. 🥇 @anna · 🥈 @ben · 🥈 @carl',
  );
  assert.equal(formatSystemEvent({ ...base, type: 'challenge_ended', completed_usernames: [], podium: [] }, me), '🏁 „10k Woche“ ist vorbei. Diesmal hat niemand das Ziel erreicht.');
  assert.equal(formatSystemEvent({ ...base, type: 'challenge_cancelled', actor_id: null }, me), 'Die Challenge „10k Woche“ wurde abgesagt.');
  assert.equal(formatSystemEvent({ ...base, type: 'challenge_cancelled', actor_id: 'x', actor_username: 'anna' }, me), '@anna hat die Challenge „10k Woche“ abgesagt.');
  assert.equal(formatSystemEvent({ ...base, type: 'challenge_cancelled', actor_id: me }, me), 'Du hast die Challenge „10k Woche“ abgesagt.');
  assert.equal(getSystemEventChallengeId({ ...base, type: 'challenge_cancelled' }), 'c1');
  assert.equal(getSystemEventChallengeId({ type: 'renamed', challenge_id: 'c1' }), null);
});
