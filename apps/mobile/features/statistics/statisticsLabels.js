// Shared labels for the personal statistics screens.

export const STATISTICS_PERIOD_KEYS = ['day', 'week', 'month', 'year', 'all'];

export const STATISTICS_PERIOD_LABELS = {
  day: 'Heute',
  week: 'Woche',
  month: 'Monat',
  year: 'Jahr',
  all: 'Gesamt',
};

export const STATISTICS_TOOL_LABELS = {
  training: 'Trainingsplan',
  running: 'Laufen',
  todo: 'To-do',
  habits: 'Gewohnheiten',
  steps: 'Schritte',
  journal: 'Journal',
  goals: 'Ziele',
  planner: 'Tagesplaner',
  notes: 'Notizen',
  leitfragen: 'Leitfragen',
  activity: 'GROW-Aktivität',
  feed: 'Feed & Beiträge',
  points: 'GROW Points',
};

/** Returns a known period key; anything else (missing, malformed route params) falls back to "day". */
export function normalizeStatisticsPeriod(value) {
  const key = Array.isArray(value) ? value[0] : value;
  return STATISTICS_PERIOD_KEYS.includes(key) ? key : 'day';
}

/** Returns a known tool key or null. */
export function normalizeStatisticsTool(value) {
  const key = Array.isArray(value) ? value[0] : value;
  return Object.prototype.hasOwnProperty.call(STATISTICS_TOOL_LABELS, key) ? key : null;
}
