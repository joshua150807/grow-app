// Turns statistics values from the API into the short German texts shown on tiles and rows.

export const NO_DATA_LABEL = 'Keine Daten';

export function formatInteger(value) {
  return Math.round(Number(value) || 0).toLocaleString('de-DE');
}

export function formatDecimal(value, digits = 1) {
  return (Number(value) || 0).toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: digits });
}

function plural(count, singular, pluralForm) {
  return `${formatInteger(count)} ${Math.round(count) === 1 ? singular : pluralForm}`;
}

/**
 * Headline text for a tool tile. `summary` is one entry of `tools` from the overview API.
 * `null` values mean "Keine Daten" and are never shown as 0.
 */
export function formatToolValue(summary, { leitfragenTotal = null } = {}) {
  // Goals: the tile shows how many goals are set; `total` comes from newer backends, older ones only send
  // the goals completed in the period (`value`).
  if (summary?.id === 'goals' && Number.isInteger(summary.total)) return plural(summary.total, 'Ziel gesetzt', 'Ziele gesetzt');
  if (!summary || summary.value === null || summary.value === undefined) return NO_DATA_LABEL;
  const { id, value, total } = summary;
  switch (id) {
    case 'training': return plural(value, 'Training', 'Trainings');
    case 'running': return `${formatDecimal(value)} km`;
    case 'todo': return `${formatInteger(value)} erledigt`;
    case 'habits': return total ? `${formatInteger(value)} von ${formatInteger(total)} erfüllt` : NO_DATA_LABEL;
    case 'steps': return summary.unit === 'steps_per_day' ? `Ø ${formatInteger(value)} Schritte` : `${formatInteger(value)} Schritte`;
    case 'journal': return plural(value, 'Journaltag', 'Journaltage');
    case 'goals': return `${formatInteger(value)} erreicht`;
    case 'planner': return plural(value, 'geplanter Tag', 'geplante Tage');
    case 'notes': return plural(value, 'neue Notiz', 'neue Notizen');
    case 'leitfragen': return leitfragenTotal
      ? `${formatInteger(value)} von ${formatInteger(leitfragenTotal)} beantwortet`
      : `${formatInteger(value)} beantwortet`;
    default: return formatInteger(value);
  }
}

/** Streak value for the activity row: the streak at the end of past periods, otherwise the current one. */
export function formatActivityValue(activity, isCurrent) {
  if (!activity) return NO_DATA_LABEL;
  const streak = isCurrent ? activity.current_streak : activity.streak_at_period_end;
  return `${plural(streak, 'Tag', 'Tage')} Streak`;
}

export function formatPointsValue(points) {
  if (!points) return NO_DATA_LABEL;
  if (points.earned_in_period === null || points.earned_in_period === undefined) {
    return `${formatInteger(points.balance)} Points`;
  }
  return `+${formatInteger(points.earned_in_period)} Points`;
}

export function formatFeedValue(feed) {
  if (!feed) return NO_DATA_LABEL;
  return `${formatInteger(feed.saved)} gespeichert`;
}

export function formatFeedbackValue(feedback) {
  if (!feedback || feedback.submitted === null || feedback.submitted === undefined) return NO_DATA_LABEL;
  return plural(feedback.submitted, 'Rückmeldung', 'Rückmeldungen');
}
