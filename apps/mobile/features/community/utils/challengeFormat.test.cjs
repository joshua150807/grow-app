const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const format = loadModule(path.resolve(__dirname, './challengeFormat.js'));

const base = {
  metric: 'steps', goalType: 'daily', target: 10000, status: 'running', daysLeft: 4,
  startsOn: '2026-12-10', endsOn: '2026-12-16',
};

test('values read like German UI text (C2)', () => {
  assert.equal(format.formatNumber(1234567), '1.234.567');
  assert.equal(format.formatMetricValue('steps', 8432), '8.432 Schritte');
  assert.equal(format.formatMetricValue('steps', 8432, { short: true }), '8.432');
  assert.equal(format.formatMetricValue('deep_work_minutes', 45), '45 Min.');
  assert.equal(format.formatMetricValue('deep_work_minutes', 90), '1 Std. 30 Min.');
  assert.equal(format.formatMetricValue('deep_work_minutes', 120), '2 Std.');
  assert.equal(format.formatMetricValue('training_sessions', 1), '1 Training');
  assert.equal(format.formatMetricValue('training_sessions', 3), '3 Trainings');
  assert.equal(format.formatGoal(base), '10.000 Schritte pro Tag');
  assert.equal(format.formatGoal({ ...base, goalType: 'total', target: 100000 }), '100.000 Schritte insgesamt');
  assert.equal(format.suggestTitle({ ...base, days: 7 }), '7 Tage · 10.000 Schritte am Tag');
  assert.equal(format.suggestTitle({ metric: 'training_sessions', goalType: 'total', target: 10, days: 14 }), '10 Trainings in 14 Tagen');
  assert.equal(format.formatPeriod(base), '10.12. – 16.12.');
});

test('targets stay inside the API ranges (C2)', () => {
  assert.equal(format.clampTarget('steps', 'daily', 200), 1000);
  assert.equal(format.clampTarget('steps', 'daily', 90000), 50000);
  assert.equal(format.clampTarget('training_sessions', 'daily', 2.4), 2);
  assert.equal(format.stepTarget('steps', 'daily', 10000, 1), 11000);
  assert.equal(format.stepTarget('steps', 'daily', 10500, -1), 10000);
  assert.equal(format.stepTarget('steps', 'daily', 1000, -1), 1000);
  assert.equal(format.stepTarget('training_sessions', 'daily', 3, 1), 3);
  assert.equal(format.stepTarget('deep_work_minutes', 'daily', 60, 1), 75);
  for (const metric of Object.keys(format.TARGET_PRESETS)) {
    for (const goal of ['daily', 'total']) {
      const [min, max] = format.TARGET_RANGES[metric][goal];
      for (const preset of format.TARGET_PRESETS[metric][goal]) assert.ok(preset >= min && preset <= max, `${metric} ${goal} ${preset}`);
      const fallback = format.defaultTarget(metric, goal);
      assert.ok(format.TARGET_PRESETS[metric][goal].includes(fallback));
    }
  }
});

test('time left and progress lines (C2)', () => {
  const now = new Date(2026, 11, 13, 10);
  assert.equal(format.formatTimeLeft(base, now), 'Noch 4 Tage');
  assert.equal(format.formatTimeLeft({ ...base, daysLeft: 1 }, now), 'Letzter Tag');
  assert.equal(format.formatTimeLeft({ ...base, status: 'ended' }, now), 'Beendet');
  assert.equal(format.formatTimeLeft({ ...base, status: 'upcoming', startsOn: '2026-12-14' }, now), 'Startet morgen');
  assert.equal(format.formatTimeLeft({ ...base, status: 'upcoming', startsOn: '2026-12-20' }, now), 'Startet in 7 Tagen');
  assert.equal(format.localDate(1, now), '2026-12-14');
  assert.equal(format.localDate(19, now), '2027-01-01');

  const progress = { today: 4200, total: 30200, daysMet: 2, requiredDays: 7, percent: 0.28, completed: false, missed: false };
  assert.equal(format.formatProgressLine({ ...base, myProgress: progress }), 'Heute 4.200 / 10.000 Schritte');
  assert.equal(format.formatProgressLine({ ...base, goalType: 'total', target: 100000, myProgress: progress }), '30.200 / 100.000 Schritte');
  assert.equal(format.formatProgressLine({ ...base, myProgress: null }), '10.000 Schritte pro Tag');
  assert.equal(format.getProgressState({ ...base, myProgress: progress }), null);
  assert.equal(format.getProgressState({ ...base, myProgress: { ...progress, today: 10000 } }).label, 'Heute geschafft');
  assert.equal(format.getProgressState({ ...base, myProgress: { ...progress, missed: true } }).tone, 'missed');
  assert.equal(format.getProgressState({ ...base, myProgress: { ...progress, completed: true } }).label, 'Ziel erreicht');
  assert.equal(format.formatParticipantProgress(base, progress), '2 von 7 Tagen');
  assert.equal(format.formatParticipantProgress({ ...base, goalType: 'total' }, progress), '30.200 Schritte');
});

test('history bars scale to the target for daily goals (C2)', () => {
  const history = [{ date: '2026-12-10', value: 5000 }, { date: '2026-12-11', value: 0 }, { date: '2026-12-12', value: 20000 }];
  const bars = format.buildHistoryBars(history, { target: 10000, goalType: 'daily' });
  assert.deepEqual(bars.map((bar) => bar.height), [0.25, 0, 1]);
  assert.equal(format.historyTargetLine(history, { target: 10000, goalType: 'daily' }), 0.5);
  assert.equal(format.historyTargetLine(history, { target: 10000, goalType: 'total' }), null);
  assert.equal(format.weekdayLabel('2026-12-13'), 'So');
  assert.equal(format.challengeListsEmpty({ invites: [], active: [], discover: [] }), true);
});

test('start options skip a duplicate Monday (C2)', () => {
  const sunday = format.startOptions(new Date(2026, 11, 13, 10));
  assert.deepEqual(sunday.map((option) => option.key), ['today', 'tomorrow']);
  assert.equal(sunday[0].date, null);
  assert.equal(sunday[1].date, '2026-12-14');
  const wednesday = format.startOptions(new Date(2026, 11, 16, 10));
  assert.deepEqual(wednesday.map((option) => option.date), [null, '2026-12-17', '2026-12-21']);
  assert.equal(wednesday[2].label, 'Montag, 21.12.');
});

test('C4: fixed Grow Points, places with medals and the done line', () => {
  assert.deepEqual([3, 7, 30, 0].map(format.challengeRewardPoints), [21, 49, 210, 0]);
  assert.equal(format.formatPlace(1), '🥇 Platz 1');
  assert.equal(format.formatPlace(4), 'Platz 4');
  assert.equal(format.formatPlace(null), null);
  const done = { ...base, status: 'ended', rankingEnabled: true, participantCount: 5, myStatus: 'joined', myProgress: { completed: true } };
  assert.equal(format.formatDoneLine({ ...done, myRank: 2, myRewardPoints: 49 }), 'Geschafft · 🥈 Platz 2 · +49 Punkte');
  assert.equal(format.formatDoneLine({ ...done, myProgress: { completed: false }, myRank: 4, myRewardPoints: 0 }), 'Nicht geschafft · Platz 4');
  assert.equal(format.formatDoneLine({ ...done, rankingEnabled: false, myRank: 1, myRewardPoints: null }), 'Geschafft');
  assert.equal(format.formatDoneLine({ ...done, status: 'cancelled' }), 'Abgesagt');
  assert.equal(format.formatDoneLine({ ...done, myStatus: 'left' }), 'Verlassen');
  assert.equal(format.formatTimeLeft({ ...base, status: 'cancelled' }), 'Abgesagt');
});

test('C4: result card uses booked results, else the live ranking with pending points', () => {
  const ended = {
    ...base, kind: 'official', status: 'ended', rankingEnabled: true, participantCount: 3, rewardPoints: 49,
    myStatus: 'joined', myProgress: { completed: true }, myRank: null, myRewardPoints: null,
    participants: [{ isMe: false, rank: 1 }, { isMe: true, rank: 2 }, { isMe: false, rank: 3 }],
  };
  assert.deepEqual(format.getChallengeResult(ended), { completed: true, title: 'Geschafft 🏆', place: '🥈 Platz 2 von 3', points: 49, pending: true });
  assert.deepEqual(format.getChallengeResult({ ...ended, myRank: 1, myRewardPoints: 0 }), { completed: true, title: 'Geschafft 🏆', place: '🥇 Platz 1 von 3', points: 0, pending: false });
  assert.deepEqual(format.getChallengeResult({ ...ended, kind: 'private', myProgress: { completed: false } }), { completed: false, title: 'Diesmal nicht', place: '🥈 Platz 2 von 3', points: 0, pending: false });
  assert.equal(format.getChallengeResult({ ...ended, status: 'running' }), null);
  assert.equal(format.getChallengeResult({ ...ended, myStatus: 'left' }), null);
});
