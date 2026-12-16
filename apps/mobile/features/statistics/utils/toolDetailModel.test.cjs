const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../statisticsTestLoader.cjs');

const periodUtils = loadModule(path.resolve(__dirname, 'periodUtils.js'));
const statisticsFormat = loadModule(path.resolve(__dirname, 'statisticsFormat.js'));
const detailFormat = loadModule(path.resolve(__dirname, 'detailFormat.js'), { './periodUtils': periodUtils, './statisticsFormat': statisticsFormat });
const leitfragenAreas = loadModule(path.resolve(__dirname, '../../tools/leitfragen/data/leitfragenAreas.js'));
const leitfragenArchive = loadModule(path.resolve(__dirname, '../../tools/leitfragen/data/leitfragenArchive.js'));
const { buildToolDetail, TOOL_ROUTES } = loadModule(path.resolve(__dirname, 'toolDetailModel.js'), {
  '../../tools/leitfragen/data/leitfragenAreas': leitfragenAreas,
  '../../tools/leitfragen/data/leitfragenArchive': leitfragenArchive,
  './detailAccess': loadModule(path.resolve(__dirname, 'detailAccess.js')),
  './detailFormat': detailFormat,
  './statisticsFormat': statisticsFormat,
});

const metric = (model, label) => model.metrics.find((entry) => entry.label === label);
const week = { period: 'week', isCurrent: false };

test('training shows key figures, measured time basis and exercise progression with personal bests', () => {
  const model = buildToolDetail('training', {
    sessions: 3, training_days: 2, sets: 9, reps: 63, volume_kg: 4560, duration_minutes: 55, measured_sessions: 1,
    exercises: [{
      name: 'Bankdrücken', sessions: 2,
      first: { date: '2026-11-23', weight: 90, sets: 3, reps: 8 }, last: { date: '2026-11-25', weight: 100, sets: 2, reps: 6 },
      best_weight: 100, previous_best_weight: 97.5, is_personal_best: true,
    }],
    recent_sessions: [{ id: 's1', date: '2026-11-25', name: 'Push', exercise_count: 3, duration_minutes: 55 }],
  }, week);
  assert.equal(metric(model, 'Volumen').value, '4.560 kg');
  assert.deepEqual(metric(model, 'Trainingszeit'), { label: 'Trainingszeit', value: '55 min', note: 'aus 1 gemessenem Training' });
  const exercise = model.sections[0].rows[0];
  assert.equal(exercise.subtitle, '8 × 90 kg → 6 × 100 kg · Bestwert 100 kg');
  assert.equal(exercise.badge, 'Bestleistung');
  assert.deepEqual(model.sections[1].rows[0], { title: 'Push', subtitle: '25. Nov. · 3 Übungen', value: '55 min' });
  assert.equal(model.toolRoute.href, '/tools/training-plan');
});

test('training without time measurement shows "Keine Daten" instead of 0 minutes', () => {
  const model = buildToolDetail('training', { sessions: 1, duration_minutes: null, measured_sessions: 0 }, week);
  assert.equal(metric(model, 'Trainingszeit').value, null);
  assert.equal(model.sections[0].rows.length, 0);
});

test('running explains runs without distance', () => {
  const model = buildToolDetail('running', {
    runs: 2, runs_without_distance: 1, distance_km: 5, duration_minutes: 55, avg_pace_seconds_per_km: 300,
    longest_run_km: 5, km_per_week: 5, recent_runs: [{ id: 'r', date: '2026-11-26', distance_km: null, duration_minutes: 30 }],
  }, week);
  assert.equal(metric(model, 'Ø Pace').value, '5:00 /km');
  assert.match(model.notices[0], /1 Lauf ohne Distanz/);
  assert.equal(model.sections[0].rows[0].value, 'ohne Distanz');
  assert.equal(buildToolDetail('running', { km_per_week: null }, { period: 'day' }).metrics.some((m) => m.label === 'Kilometer pro Woche'), false);
});

test('todo shows on-time share, current state and deleted tasks', () => {
  const model = buildToolDetail('todo', {
    completed: 3, completed_with_due: 2, on_time: 1, snapshot: { open_now: 4, overdue_now: 1 },
    completed_items: [{ id: 'a', title: null, completed_at: '2026-11-26T10:00:00Z', due_at: null, on_time: null },
      { id: 'b', title: 'Steuer', completed_at: '2026-11-25T10:00:00Z', due_at: '2026-11-24T10:00:00Z', on_time: false }],
  }, week);
  assert.equal(metric(model, 'Pünktlich erledigt').value, '1 von 2');
  assert.equal(model.notices[0], 'Aktueller Stand: 4 offen, davon 1 überfällig.');
  assert.equal(model.sections[0].rows[0].title, 'Gelöschte Aufgabe');
  assert.equal(model.sections[0].rows[1].value, 'Verspätet');
});

test('habits show the calendar only for week and month', () => {
  const data = { fulfilled: 2, due: 3, rate: 67, habits: [{ id: 'h', name: 'Lesen', fulfilled: 2, due: 3, current_streak: 0, longest_streak: 6, calendar: [{ date: '2026-11-23', status: 'done' }] }] };
  const weekModel = buildToolDetail('habits', data, week);
  assert.equal(metric(weekModel, 'Erfüllt').value, '2 von 3');
  assert.equal(metric(weekModel, 'Erfüllungsquote').value, '67 %');
  assert.equal(weekModel.sections[0].rows[0].calendar.length, 1);
  assert.equal(weekModel.sections[0].showCalendarLegend, true);
  assert.equal(buildToolDetail('habits', data, { period: 'year' }).sections[0].rows[0].calendar, null);
  assert.equal(metric(buildToolDetail('habits', { due: 0 }, week), 'Erfüllt').value, null);
});

test('steps name the measured days and keep gaps', () => {
  const model = buildToolDetail('steps', { total: 18000, average: 9000, days_with_data: 2, best_day: { date: '2026-11-24', steps: 10000 } }, week);
  assert.deepEqual(metric(model, 'Ø pro Tag'), { label: 'Ø pro Tag', value: '9.000', note: 'an 2 Tagen gemessen' });
  assert.equal(metric(model, 'Bester Tag').note, '24. November 2026');
  const empty = buildToolDetail('steps', { total: 0, average: null, days_with_data: 0, best_day: null }, week);
  assert.equal(metric(empty, 'Schritte gesamt').value, null);
});

test('steps on a single day show only the step count', () => {
  const day = { period: 'day', isCurrent: true };
  const model = buildToolDetail('steps', { total: 50, average: 50, days_with_data: 1, best_day: { date: '2026-12-15', steps: 50 } }, day);
  assert.deepEqual(model.metrics, [{ label: 'Schritte', value: '50' }]);
  assert.deepEqual(model.notices, []);
  assert.equal(model.chart, null);
  const empty = buildToolDetail('steps', { total: 0, average: null, days_with_data: 0, best_day: null }, day);
  assert.equal(metric(empty, 'Schritte').value, null);
});

test('leitfragen show progress per life area, the next open area and old answers separately', () => {
  const [firstArea, secondArea] = leitfragenAreas.LEITFRAGEN_AREAS;
  const total = leitfragenAreas.LEITFRAGEN_AREAS.reduce((sum, area) => sum + area.questions.length, 0);
  const model = buildToolDetail('leitfragen', {
    answered: firstArea.questions.length + 2,
    answered_in_period: 1,
    answered_keys: [...firstArea.questions.map((question) => question.key), 'dream_life', 'where_one_year'],
    last_edited: { question_key: firstArea.questions[0].key, updated_at: '2026-11-25T10:00:00Z' },
  }, week);

  assert.equal(metric(model, 'Beantwortet').value, `${firstArea.questions.length} von ${total}`);
  assert.equal(metric(model, 'Abgeschlossene Bereiche').value, `1 von ${leitfragenAreas.LEITFRAGEN_AREAS.length}`);
  const rows = model.sections[0].rows;
  assert.equal(rows.length, leitfragenAreas.LEITFRAGEN_AREAS.length);
  assert.deepEqual(rows[0], { title: firstArea.title, value: '✓ abgeschlossen', badge: null, highlighted: false, href: `/tools/leitfragen/${firstArea.key}` });
  assert.equal(rows[1].title, secondArea.title);
  assert.equal(rows[1].badge, 'Nächster');
  assert.equal(rows[1].value, `0 von ${secondArea.questions.length}`);
  assert.equal(model.notices[0], `Zuletzt bearbeitet: ${firstArea.questions[0].title} (25. Nov.)`);
  assert.equal(model.notices[1], 'Dazu 2 Antworten aus der früheren Version (im Archiv).');
});

test('activity, points, feed, journal, goals, planner and notes build without errors', () => {
  const activity = buildToolDetail('activity', { current_streak: 5, longest_streak: 9, streak_at_period_end: 2, active_days: 4, by_source: { training: 3 } }, week);
  assert.equal(metric(activity, 'Streak am Ende des Zeitraums').value, '2 Tage');
  assert.equal(activity.sections[0].rows.find((row) => row.title === 'Training').value, '3 Tage');
  assert.equal(buildToolDetail('activity', {}, { period: 'week', isCurrent: true }).metrics.some((m) => m.label.startsWith('Streak am Ende')), false);

  const points = buildToolDetail('points', { earned: 27, spent: 3, balance: 416, by_source: [{ source: 'feedback_sent', points: 25 }], entries: [{ created_at: '2026-11-27T10:00:00Z', points: -3, source: 'admin' }] }, week);
  assert.equal(metric(points, 'Verdient').value, '+27');
  assert.equal(metric(points, 'Abgezogen').value, '−3');
  assert.equal(points.sections[0].rows[0].title, 'Feedback gesendet');
  assert.equal(points.sections[1].rows[0].value, '−3');
  assert.equal(points.toolRoute, null);

  assert.equal(metric(buildToolDetail('feed', { saved: 4, rated: null }, week), 'Bewertete Videos').value, null);
  assert.equal(buildToolDetail('journal', { entries: 3, entry_dates: ['2026-11-24', '2026-11-26'] }, week).sections[0].rows[0].title, '26. November 2026');
  assert.equal(buildToolDetail('goals', { active_items: [{ id: 'g', name: 'Marathon', deadline: '2026-12-31' }] }, week).sections[1].rows[0].subtitle, 'Deadline 31. Dez.');
  const goals = buildToolDetail('goals', { total_set: 7, created: 1, completed: 0, active_now: 6 }, week);
  assert.deepEqual(goals.metrics[0], { label: 'Gesetzt', value: '7', note: 'gespeicherte Ziele' });
  assert.equal(buildToolDetail('goals', { created: 1 }, week).metrics[0].label, 'Neue Ziele');
  assert.equal(metric(buildToolDetail('planner', { planned_minutes: 90 }, week), 'Geplante Zeit').value, '1 h 30 min');
  assert.equal(buildToolDetail('notes', { items: [{ id: 'n', created_at: '2026-11-26T09:00:00Z', preview: 'Idee' }] }, week).sections[0].rows[0].href, '/tools/notes');
});

test('survives broken or missing data and unknown tools', () => {
  for (const tool of Object.keys(TOOL_ROUTES).concat(['activity', 'points'])) {
    assert.ok(buildToolDetail(tool, null, week), tool);
    assert.ok(buildToolDetail(tool, { exercises: 'x', habits: 7, items: null }, week), tool);
  }
  assert.equal(buildToolDetail('nutrition', {}, week), null);
});
