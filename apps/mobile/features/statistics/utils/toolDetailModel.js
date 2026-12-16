// View model of the statistics detail screens: turns the tool-specific `data` of the detail API into key
// figures, a chart configuration and list sections. Pure JS, so every tool is unit-tested without React.

import { LEITFRAGEN_ARCHIVE_QUESTIONS } from '../../tools/leitfragen/data/leitfragenArchive';
import { LEITFRAGEN_AREAS } from '../../tools/leitfragen/data/leitfragenAreas';
import { asArray, asCount, asNumber, asObject, asString } from './detailAccess';
import {
  ACTIVITY_SOURCE_LABELS,
  formatDayLong,
  formatDayShort,
  formatDurationMinutes,
  formatKm,
  formatPace,
  formatPercent,
  formatPointSource,
  formatVolume,
} from './detailFormat';
import { formatDecimal, formatInteger } from './statisticsFormat';

/** Route of the tool itself ("Zum Tool"), or null. */
export const TOOL_ROUTES = {
  training: { href: '/tools/training-plan', label: 'Zum Trainingsplan' },
  running: { href: '/tools/training-plan', label: 'Zum Trainingsplan' },
  todo: { href: '/tools/todo', label: 'Zu den To-dos' },
  habits: { href: '/tools/habits', label: 'Zu den Gewohnheiten' },
  journal: { href: '/tools/journal', label: 'Journal öffnen' },
  goals: { href: '/tools/goals', label: 'Zu den Zielen' },
  planner: { href: '/tools/daily-planner', label: 'Zum Tagesplaner' },
  notes: { href: '/tools/notes', label: 'Notizen öffnen' },
  leitfragen: { href: '/tools/leitfragen', label: 'Zu den Leitfragen' },
  steps: { href: '/tools', label: 'Zum Active Tracker' },
  feed: { href: '/', label: 'Zum Feed' },
};

const count = (value, singular, plural) => `${formatInteger(value)} ${value === 1 ? singular : plural}`;

function snapshotText(snapshot) {
  const item = asObject(snapshot);
  if (!item) return null;
  const weight = asNumber(item.weight);
  const reps = asNumber(item.reps);
  if (weight !== null && reps !== null) return `${formatInteger(reps)} × ${formatDecimal(weight, 2)} kg`;
  if (weight !== null) return `${formatDecimal(weight, 2)} kg`;
  if (reps !== null) return `${formatInteger(reps)} Wdh.`;
  return null;
}

function training(data) {
  const measured = asCount(data.measured_sessions);
  const duration = asNumber(data.duration_minutes);
  const exercises = asArray(data.exercises).map((exercise) => {
    const first = snapshotText(exercise.first);
    const last = snapshotText(exercise.last);
    const progression = first && last && first !== last ? `${first} → ${last}` : last ?? first;
    const best = asNumber(exercise.best_weight);
    return {
      title: asString(exercise.name, 'Übung'),
      subtitle: [progression, best !== null ? `Bestwert ${formatDecimal(best, 2)} kg` : null].filter(Boolean).join(' · '),
      value: count(asCount(exercise.sessions), 'Training', 'Trainings'),
      badge: exercise.is_personal_best === true ? 'Bestleistung' : null,
    };
  });
  const recent = asArray(data.recent_sessions).map((session) => {
    const minutes = asNumber(session.duration_minutes);
    return {
      title: asString(session.name, 'Training'),
      subtitle: [formatDayShort(session.date), count(asCount(session.exercise_count), 'Übung', 'Übungen')].join(' · '),
      value: minutes !== null ? formatDurationMinutes(minutes) : null,
    };
  });
  return {
    metrics: [
      { label: 'Trainings', value: formatInteger(asCount(data.sessions)) },
      { label: 'Trainingstage', value: formatInteger(asCount(data.training_days)) },
      { label: 'Sätze', value: formatInteger(asCount(data.sets)) },
      { label: 'Wiederholungen', value: formatInteger(asCount(data.reps)) },
      { label: 'Volumen', value: formatVolume(asNumber(data.volume_kg, 0)), note: 'Gewicht × Wiederholungen' },
      {
        label: 'Trainingszeit',
        value: duration !== null ? formatDurationMinutes(duration) : null,
        note: measured > 0 ? `aus ${count(measured, 'gemessenem Training', 'gemessenen Trainings')}` : 'nur mit Zeitmessung',
      },
    ],
    chart: { title: 'Trainings im Verlauf', unit: 'trainings' },
    sections: [
      { title: 'Übungen', hint: 'Erster und letzter Wert im Zeitraum', empty: 'Keine Übungen im Zeitraum.', rows: exercises },
      { title: 'Letzte Trainings', empty: 'Keine Trainings im Zeitraum.', rows: recent },
    ],
  };
}

function running(data) {
  const withoutDistance = asCount(data.runs_without_distance);
  const pace = asNumber(data.avg_pace_seconds_per_km);
  const longest = asNumber(data.longest_run_km);
  const perWeek = asNumber(data.km_per_week);
  return {
    metrics: [
      { label: 'Läufe', value: formatInteger(asCount(data.runs)) },
      { label: 'Kilometer', value: formatKm(asNumber(data.distance_km, 0)) },
      { label: 'Laufzeit', value: formatDurationMinutes(asNumber(data.duration_minutes, 0)) },
      { label: 'Ø Pace', value: pace !== null ? formatPace(pace) : null, note: 'Gesamtzeit ÷ Gesamtdistanz' },
      { label: 'Längster Lauf', value: longest !== null ? formatKm(longest) : null },
      perWeek !== null ? { label: 'Kilometer pro Woche', value: formatKm(perWeek) } : null,
    ],
    notices: withoutDistance > 0 ? [`${count(withoutDistance, 'Lauf', 'Läufe')} ohne Distanz – nicht in Kilometern und Pace enthalten.`] : [],
    chart: { title: 'Kilometer im Verlauf', unit: 'km' },
    sections: [{
      title: 'Letzte Läufe',
      empty: 'Keine Läufe im Zeitraum.',
      rows: asArray(data.recent_runs).map((run) => {
        const km = asNumber(run.distance_km);
        const minutes = asNumber(run.duration_minutes);
        return {
          title: formatDayLong(run.date) || 'Lauf',
          subtitle: minutes !== null ? formatDurationMinutes(minutes) : null,
          value: km !== null ? formatKm(km) : 'ohne Distanz',
        };
      }),
    }],
  };
}

function todo(data) {
  const withDue = asCount(data.completed_with_due);
  const snapshot = asObject(data.snapshot);
  return {
    metrics: [
      { label: 'Erledigt', value: formatInteger(asCount(data.completed)) },
      {
        label: 'Pünktlich erledigt',
        value: withDue > 0 ? `${formatInteger(asCount(data.on_time))} von ${formatInteger(withDue)}` : null,
        note: 'Aufgaben mit Fälligkeitsdatum',
      },
    ],
    notices: snapshot
      ? [`Aktueller Stand: ${formatInteger(asCount(snapshot.open_now))} offen, davon ${formatInteger(asCount(snapshot.overdue_now))} überfällig.`]
      : [],
    chart: { title: 'Erledigte Aufgaben', unit: 'todos' },
    sections: [{
      title: 'Erledigte Aufgaben',
      empty: 'Keine erledigten Aufgaben im Zeitraum.',
      rows: asArray(data.completed_items).map((item) => ({
        title: asString(item.title, 'Gelöschte Aufgabe'),
        subtitle: formatDayShort(item.completed_at),
        value: item.on_time === true ? 'Pünktlich' : item.on_time === false ? 'Verspätet' : null,
      })),
    }],
  };
}

function habits(data, context) {
  const due = asCount(data.due);
  const rate = asNumber(data.rate);
  const showCalendar = context.period === 'week' || context.period === 'month';
  return {
    metrics: [
      { label: 'Erfüllt', value: due > 0 ? `${formatInteger(asCount(data.fulfilled))} von ${formatInteger(due)}` : null, note: 'fällige Wiederholungen' },
      { label: 'Erfüllungsquote', value: rate !== null ? formatPercent(rate) : null },
    ],
    chart: { title: 'Erfüllte Wiederholungen', unit: 'habits' },
    sections: [{
      title: 'Deine Gewohnheiten',
      empty: 'Noch keine Gewohnheiten angelegt.',
      showCalendarLegend: showCalendar,
      rows: asArray(data.habits).map((habit) => {
        const habitDue = asCount(habit.due);
        return {
          title: asString(habit.name, 'Gewohnheit'),
          subtitle: `Serie ${formatInteger(asCount(habit.current_streak))} · längste ${formatInteger(asCount(habit.longest_streak))}`,
          value: habitDue > 0 ? `${formatInteger(asCount(habit.fulfilled))} von ${formatInteger(habitDue)}` : 'nicht fällig',
          calendar: showCalendar ? asArray(habit.calendar) : null,
        };
      }),
    }],
  };
}

function steps(data, context) {
  const days = asCount(data.days_with_data);
  // A single day only has one value, so average, best day and the gap notice would just repeat it.
  if (context.period === 'day') {
    return {
      metrics: [{ label: 'Schritte', value: days > 0 ? formatInteger(asCount(data.total)) : null }],
      chart: null,
      sections: [],
    };
  }
  const average = asNumber(data.average);
  const best = asObject(data.best_day);
  return {
    metrics: [
      { label: 'Schritte gesamt', value: days > 0 ? formatInteger(asCount(data.total)) : null },
      { label: 'Ø pro Tag', value: average !== null ? formatInteger(average) : null, note: days > 0 ? `an ${count(days, 'Tag', 'Tagen')} gemessen` : null },
      { label: 'Bester Tag', value: best ? formatInteger(asCount(best.steps)) : null, note: best ? formatDayLong(best.date) : null },
    ],
    notices: ['Tage ohne Messung zählen nicht als 0, sondern bleiben eine Lücke.'],
    chart: { title: 'Schritte im Verlauf', unit: 'steps' },
    sections: [],
  };
}

function journal(data) {
  return {
    metrics: [
      { label: 'Einträge', value: formatInteger(asCount(data.entries)) },
      { label: 'Journaltage', value: formatInteger(asCount(data.journal_days)) },
      { label: 'Aktuelle Serie', value: count(asCount(data.current_streak), 'Tag', 'Tage') },
      { label: 'Längste Serie', value: count(asCount(data.longest_streak), 'Tag', 'Tage') },
    ],
    chart: { title: 'Journaltage', unit: 'days' },
    sections: [{
      title: 'Tage mit Eintrag',
      empty: 'Keine Einträge im Zeitraum.',
      rows: (Array.isArray(data.entry_dates) ? data.entry_dates : [])
        .filter((date) => typeof date === 'string')
        .slice()
        .reverse()
        .map((date) => ({ title: formatDayLong(date) })),
    }],
  };
}

function goalRow(goal) {
  return {
    title: asString(goal.name, 'Ziel'),
    subtitle: asString(goal.deadline) ? `Deadline ${formatDayShort(goal.deadline)}` : null,
    value: asString(goal.completed_at) ? formatDayShort(goal.completed_at) : null,
  };
}

function goals(data) {
  return {
    metrics: [
      Number.isInteger(data.total_set) ? { label: 'Gesetzt', value: formatInteger(asCount(data.total_set)), note: 'gespeicherte Ziele' } : null,
      { label: 'Neue Ziele', value: formatInteger(asCount(data.created)) },
      { label: 'Erreicht', value: formatInteger(asCount(data.completed)) },
      { label: 'Aktiv', value: formatInteger(asCount(data.active_now)), note: 'aktueller Stand' },
    ],
    chart: { title: 'Erreichte Ziele', unit: 'goals' },
    sections: [
      { title: 'Im Zeitraum erreicht', empty: 'Keine Ziele im Zeitraum erreicht.', rows: asArray(data.completed_items).map(goalRow) },
      { title: 'Aktive Ziele', empty: 'Keine aktiven Ziele.', rows: asArray(data.active_items).map(goalRow) },
    ],
  };
}

function planner(data) {
  return {
    metrics: [
      { label: 'Geplante Tage', value: formatInteger(asCount(data.planned_days)) },
      { label: 'Termine', value: formatInteger(asCount(data.events)) },
      { label: 'Geplante Zeit', value: formatDurationMinutes(asCount(data.planned_minutes)), note: 'eintägige Termine mit Uhrzeit' },
    ],
    notices: ['Geplante Dauer, keine gemessene Arbeitszeit.'],
    chart: { title: 'Geplante Tage', unit: 'days' },
    sections: [],
  };
}

function notes(data) {
  return {
    metrics: [
      { label: 'Neue Notizen', value: formatInteger(asCount(data.created)) },
      { label: 'Tage mit Notizen', value: formatInteger(asCount(data.days_with_notes)) },
    ],
    chart: { title: 'Neue Notizen', unit: 'notes' },
    sections: [{
      title: 'Notizen im Zeitraum',
      empty: 'Keine neuen Notizen im Zeitraum.',
      rows: asArray(data.items).map((item) => ({
        title: asString(item.preview, 'Notiz ohne Text'),
        subtitle: formatDayShort(item.created_at),
        href: '/tools/notes',
      })),
    }],
  };
}

function questionTitle(key) {
  for (const area of LEITFRAGEN_AREAS) {
    const question = area.questions.find((entry) => entry.key === key);
    if (question) return question.title;
  }
  return LEITFRAGEN_ARCHIVE_QUESTIONS.find((entry) => entry.key === key)?.title ?? null;
}

// Leitfragen V2: six life areas with stable question keys (`<area>_q<n>`). Answers to the first version's
// questions stay stored and readable in the archive; they are reported separately, not as progress.
function leitfragen(data) {
  const answered = new Set((Array.isArray(data.answered_keys) ? data.answered_keys : []).filter((key) => typeof key === 'string'));
  const areas = LEITFRAGEN_AREAS.map((area) => ({
    area,
    done: area.questions.filter((question) => answered.has(question.key)).length,
    total: area.questions.length,
  }));
  const totalQuestions = areas.reduce((sum, entry) => sum + entry.total, 0);
  const answeredV2 = areas.reduce((sum, entry) => sum + entry.done, 0);
  const nextArea = areas.find((entry) => entry.done < entry.total) ?? null;
  const archived = LEITFRAGEN_ARCHIVE_QUESTIONS.filter((question) => answered.has(question.key)).length;
  const lastEdited = asObject(data.last_edited);
  const lastTitle = lastEdited ? questionTitle(lastEdited.question_key) : null;

  const notices = [];
  if (lastTitle) notices.push(`Zuletzt bearbeitet: ${lastTitle} (${formatDayShort(lastEdited.updated_at)})`);
  if (archived > 0) notices.push(`Dazu ${count(archived, 'Antwort', 'Antworten')} aus der früheren Version (im Archiv).`);

  return {
    metrics: [
      { label: 'Beantwortet', value: `${formatInteger(answeredV2)} von ${formatInteger(totalQuestions)}` },
      { label: 'Abgeschlossene Bereiche', value: `${formatInteger(areas.filter((entry) => entry.done === entry.total).length)} von ${formatInteger(areas.length)}` },
      { label: 'Im Zeitraum bearbeitet', value: formatInteger(asCount(data.answered_in_period)) },
    ],
    notices,
    chart: null,
    sections: [{
      title: 'Lebensbereiche',
      hint: 'Ein Tipp öffnet deine Antworten und die nächste offene Frage.',
      rows: areas.map((entry) => ({
        title: entry.area.title,
        value: entry.done === entry.total ? '✓ abgeschlossen' : `${formatInteger(entry.done)} von ${formatInteger(entry.total)}`,
        badge: nextArea?.area.key === entry.area.key ? 'Nächster' : null,
        highlighted: nextArea?.area.key === entry.area.key,
        href: `/tools/leitfragen/${entry.area.key}`,
      })),
    }],
  };
}

function activity(data, context) {
  const bySource = asObject(data.by_source) ?? {};
  return {
    metrics: [
      { label: 'Aktuelle Streak', value: count(asCount(data.current_streak), 'Tag', 'Tage') },
      { label: 'Längste Streak', value: count(asCount(data.longest_streak), 'Tag', 'Tage') },
      context.isCurrent ? null : { label: 'Streak am Ende des Zeitraums', value: count(asCount(data.streak_at_period_end), 'Tag', 'Tage') },
      { label: 'Aktive Tage', value: formatInteger(asCount(data.active_days)) },
    ],
    notices: ['Ein Tag zählt, sobald du etwas Bewusstes gespeichert hast – z. B. ein Training, einen Journaleintrag oder eine erfüllte Gewohnheit.'],
    chart: { title: 'Aktive Tage', unit: 'days' },
    sections: [{
      title: 'Aktive Tage nach Bereich',
      rows: Object.entries(ACTIVITY_SOURCE_LABELS).map(([key, label]) => ({
        title: label,
        value: count(asCount(bySource[key]), 'Tag', 'Tage'),
      })),
    }],
  };
}

function points(data) {
  const spent = asCount(data.spent);
  return {
    metrics: [
      { label: 'Verdient', value: `+${formatInteger(asCount(data.earned))}` },
      spent > 0 ? { label: 'Abgezogen', value: `−${formatInteger(spent)}` } : null,
      { label: 'Aktueller Bestand', value: formatInteger(asCount(data.balance)) },
    ],
    chart: { title: 'Verdiente Points', unit: 'points' },
    sections: [
      {
        title: 'Wofür verdient',
        empty: 'Keine Points im Zeitraum.',
        rows: asArray(data.by_source).map((entry) => ({ title: formatPointSource(entry.source), value: `+${formatInteger(asCount(entry.points))}` })),
      },
      {
        title: 'Letzte Einträge',
        rows: asArray(data.entries).map((entry) => {
          const value = asNumber(entry.points, 0);
          return {
            title: formatPointSource(entry.source),
            subtitle: formatDayShort(entry.created_at),
            value: `${value >= 0 ? '+' : '−'}${formatInteger(Math.abs(value))}`,
          };
        }),
      },
    ],
  };
}

function feed(data) {
  const rated = asNumber(data.rated);
  return {
    metrics: [
      { label: 'Gespeicherte Videos', value: formatInteger(asCount(data.saved)) },
      { label: 'Bewertete Videos', value: rated !== null ? formatInteger(rated) : null },
    ],
    chart: { title: 'Gespeicherte Videos', unit: 'videos' },
    sections: [],
  };
}

const BUILDERS = { training, running, todo, habits, steps, journal, goals, planner, notes, leitfragen, activity, feed, points };

/**
 * Builds the detail view model. `context` = { period, isCurrent }.
 * Returns { metrics, notices, chart, sections, toolRoute }.
 */
export function buildToolDetail(tool, data, context = {}) {
  const builder = BUILDERS[tool];
  if (!builder) return null;
  const model = builder(asObject(data) ?? {}, context);
  return {
    metrics: model.metrics.filter(Boolean),
    notices: model.notices ?? [],
    chart: model.chart ?? null,
    sections: model.sections ?? [],
    toolRoute: TOOL_ROUTES[tool] ?? null,
  };
}
