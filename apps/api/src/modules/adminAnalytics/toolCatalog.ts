/**
 * Everything the admin analytics know per tool (and app area): the tracked id, the title and the
 * numbers that say how much a user did in that tool.
 *
 * Every metric query returns one row per user (`user_id`, `value`) for the time range starting at
 * `$1` (a timestamptz, or null for "all time"). Tables that live partly outside the repo migrations
 * are read through `to_jsonb(...)`, so a missing column only makes that value empty instead of
 * failing; a missing table is caught by the optional query (schema drift) and shows "keine Daten".
 */

export type ToolMetric = {
  key: string;
  label: string;
  /** 'count' (whole numbers), 'km', 'minutes' – the app formats the value with it. */
  unit: 'count' | 'km' | 'minutes';
  /** Current state (e.g. active habits) instead of something done in the range. */
  snapshot?: boolean;
  sql: string;
};

export type TrackedTool = {
  id: string;
  title: string;
  /** 'tool' = tool in the tools tab, 'area' = other part of the app (feed, community, …). */
  kind: 'tool' | 'area';
  metrics: ToolMetric[];
  note?: string;
};

/** `col >= $1` unless the range is "all time". */
const since = (expression: string) => `($1::timestamptz is null or ${expression} >= $1::timestamptz)`;
/** Timestamp column read through jsonb (null when the column does not exist). */
const jsonTs = (alias: string, column: string) => `(to_jsonb(${alias})->>'${column}')::timestamptz`;

const count = (from: string, userColumn: string, where: string) =>
  `select ${userColumn} as user_id, count(*)::numeric as value from ${from} where ${where} group by ${userColumn}`;

export const TRACKED_TOOLS: TrackedTool[] = [
  {
    id: 'todo',
    title: 'To-Do',
    kind: 'tool',
    metrics: [
      { key: 'created', label: 'Aufgaben erstellt', unit: 'count', sql: count('public.todos t', 't.user_id', since(jsonTs('t', 'created_at'))) },
      { key: 'completed', label: 'Aufgaben erledigt', unit: 'count', sql: count('public.todo_completion_events e', 'e.user_id', since('e.completed_at')) },
    ],
  },
  {
    id: 'goals',
    title: 'Ziele',
    kind: 'tool',
    metrics: [
      { key: 'created', label: 'Ziele erstellt', unit: 'count', sql: count('public.goals g', 'g.user_id', since(jsonTs('g', 'created_at'))) },
      { key: 'reached', label: 'Ziele erreicht', unit: 'count', sql: count('public.goals g', 'g.user_id', `g.completed = true and ${since(`coalesce(${jsonTs('g', 'completed_at')}, ${jsonTs('g', 'updated_at')})`)}`) },
    ],
  },
  {
    id: 'habits',
    title: 'Gewohnheiten',
    kind: 'tool',
    metrics: [
      { key: 'ticks', label: 'Abgehakt', unit: 'count', sql: count('public.habit_completions c', 'c.user_id', `($1::timestamptz is null or c.completed_date >= ($1::timestamptz at time zone 'UTC')::date)`) },
      { key: 'active', label: 'Aktive Gewohnheiten', unit: 'count', snapshot: true, sql: count('public.habits h', 'h.user_id', `${jsonTs('h', 'archived_at')} is null`) },
      { key: 'collections', label: 'Sammlungen', unit: 'count', snapshot: true, sql: count('public.habit_collections c', 'c.user_id', 'c.deleted_at is null') },
    ],
  },
  {
    id: 'running',
    title: 'Laufen',
    kind: 'tool',
    metrics: [
      { key: 'runs', label: 'Läufe', unit: 'count', sql: count('public.run_activities r', 'r.user_id', since('r.started_at')) },
      {
        key: 'km', label: 'Kilometer', unit: 'km',
        sql: `select r.user_id, round(coalesce(sum(r.distance_meters), 0) / 1000.0, 1) as value from public.run_activities r where ${since('r.started_at')} group by r.user_id`,
      },
      {
        key: 'minutes', label: 'Laufzeit', unit: 'minutes',
        sql: `select r.user_id, round(coalesce(sum(r.duration_seconds), 0) / 60.0) as value from public.run_activities r where ${since('r.started_at')} group by r.user_id`,
      },
    ],
  },
  {
    id: 'nutrition',
    title: 'Ernährung',
    kind: 'tool',
    note: 'Nur Nutzungszahlen, keine Ernährungs- oder Gewichtswerte.',
    metrics: [
      { key: 'entries', label: 'Einträge', unit: 'count', sql: count('public.nutrition_entries e', 'e.user_id', since('e.created_at')) },
      {
        key: 'days', label: 'Tage erfasst', unit: 'count',
        sql: `select e.user_id, count(distinct e.day)::numeric as value from public.nutrition_entries e where ${since('e.created_at')} group by e.user_id`,
      },
    ],
  },
  {
    id: 'training-plan',
    title: 'Trainingsplan',
    kind: 'tool',
    metrics: [
      {
        key: 'sessions', label: 'Trainings abgeschlossen', unit: 'count',
        sql: count('public.training_sessions_v2 t', 't.user_id', `t.status = 'completed' and t.unit_type in ('strength', 'mobility', 'stretching') and ${since('coalesce(t.ended_at, t.created_at)')}`),
      },
      {
        key: 'sets', label: 'Sätze', unit: 'count',
        sql: count('public.training_session_sets_v2 s', 's.user_id', `s.set_type = 'work' and s.completed_at is not null and ${since('s.completed_at')}`),
      },
      { key: 'active_plans', label: 'Aktive Pläne', unit: 'count', snapshot: true, sql: count('public.training_plans_v2 p', 'p.user_id', `p.status = 'active'`) },
    ],
  },
  {
    id: 'deep-work',
    title: 'Deep Work',
    kind: 'tool',
    note: 'Gespeichert werden nur beendete Sessions; abgebrochene Sessions kennt die Datenbank nicht.',
    metrics: [
      { key: 'sessions', label: 'Sessions', unit: 'count', sql: count('public.deep_work_sessions d', 'd.user_id', since('d.completed_at')) },
      {
        key: 'minutes', label: 'Fokuszeit', unit: 'minutes',
        sql: `select d.user_id, round(coalesce(sum(d.duration_seconds), 0) / 60.0) as value from public.deep_work_sessions d where ${since('d.completed_at')} group by d.user_id`,
      },
    ],
  },
  {
    id: 'daily-planner',
    title: 'Tagesplaner',
    kind: 'tool',
    metrics: [
      { key: 'events', label: 'Termine angelegt', unit: 'count', sql: count('public.daily_planner_events e', 'e.user_id', since(`coalesce(${jsonTs('e', 'created_at')}, e.date::timestamptz)`)) },
    ],
  },
  {
    id: 'leitfragen',
    title: 'Leitfragen',
    kind: 'tool',
    metrics: [
      {
        key: 'answered', label: 'Leitfragen beantwortet', unit: 'count',
        sql: count('public.leitfragen_answers a', 'a.user_id', `length(trim(coalesce(a.answer, ''))) > 0 and ${since(`coalesce(${jsonTs('a', 'updated_at')}, ${jsonTs('a', 'created_at')})`)}`),
      },
      { key: 'letters', label: 'Briefe an mich', unit: 'count', sql: count('public.leitfragen_letters l', 'l.user_id', since('l.created_at')) },
    ],
  },
  {
    id: 'journal',
    title: 'Journal',
    kind: 'tool',
    metrics: [
      { key: 'entries', label: 'Einträge', unit: 'count', sql: count('public.journal_entries j', 'j.user_id', since(`coalesce(${jsonTs('j', 'created_at')}, j.entry_date::timestamptz)`)) },
    ],
  },
  {
    id: 'notes',
    title: 'Notizen',
    kind: 'tool',
    metrics: [
      { key: 'entries', label: 'Notizen', unit: 'count', sql: count('public.notes n', 'n.user_id', since('n.created_at')) },
    ],
  },
  {
    id: 'affirmations',
    title: 'Affirmationen',
    kind: 'tool',
    metrics: [
      { key: 'entries', label: 'Affirmationen', unit: 'count', sql: count('public.affirmations a', 'a.user_id', since(jsonTs('a', 'created_at'))) },
    ],
  },
  {
    id: 'recommendations',
    title: 'Empfehlungen',
    kind: 'tool',
    metrics: [
      { key: 'ratings', label: 'Bewertungen', unit: 'count', sql: count('public.recommendation_ratings r', 'r.user_id', since('r.updated_at')) },
    ],
  },
  {
    id: 'mentor',
    title: 'KI Mentor',
    kind: 'tool',
    note: 'Der Mentor speichert noch nichts; gezählt werden nur Öffnungen und Zeit.',
    metrics: [],
  },
  {
    id: 'feed',
    title: 'Feed',
    kind: 'area',
    metrics: [
      { key: 'views', label: 'Videos angesehen', unit: 'count', sql: count('public.video_views v', 'v.user_id', since(jsonTs('v', 'created_at'))) },
      { key: 'ratings', label: 'Bewertungen', unit: 'count', sql: count('public.video_ratings r', 'r.user_id', since(jsonTs('r', 'created_at'))) },
      { key: 'saves', label: 'Gespeichert', unit: 'count', sql: count('public.video_bookmarks b', 'b.user_id', since('b.created_at')) },
    ],
  },
  {
    id: 'community',
    title: 'Community',
    kind: 'area',
    metrics: [
      { key: 'messages', label: 'Nachrichten', unit: 'count', sql: count('public.messages m', 'm.sender_id', `m.kind <> 'system' and m.deleted_at is null and ${since('m.created_at')}`) },
      { key: 'voice', label: 'Sprachnachrichten', unit: 'count', sql: count('public.messages m', 'm.sender_id', `m.kind = 'voice' and m.deleted_at is null and ${since('m.created_at')}`) },
    ],
  },
  {
    id: 'social',
    title: 'Social',
    kind: 'area',
    metrics: [
      { key: 'posts', label: 'Beiträge', unit: 'count', sql: count('public.posts p', 'p.author_id', `p.status <> 'removed' and ${since('p.created_at')}`) },
      { key: 'stories', label: 'Storys', unit: 'count', sql: count('public.stories s', 's.author_id', `s.status <> 'removed' and ${since('s.created_at')}`) },
      { key: 'comments', label: 'Kommentare', unit: 'count', sql: count('public.post_comments c', 'c.author_id', `c.status <> 'removed' and ${since('c.created_at')}`) },
    ],
  },
];

const BY_ID = new Map(TRACKED_TOOLS.map((tool) => [tool.id, tool]));

export const TRACKED_TOOL_IDS = TRACKED_TOOLS.map((tool) => tool.id) as [string, ...string[]];

export function findTrackedTool(id: string): TrackedTool | null {
  return BY_ID.get(id) ?? null;
}
