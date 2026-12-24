/**
 * Which tool or app area a route belongs to, for the usage analytics in the admin dashboard.
 * The ids must match the API allowlist (apps/api/src/modules/adminAnalytics/toolCatalog.ts).
 */

/** Parts of the app outside the tools tab (feed, community, social) and the mentor. */
export const TRACKED_AREAS = [
  { id: 'mentor', title: 'KI Mentor', prefixes: ['/tools/mentor', '/mentor'] },
  { id: 'feed', title: 'Feed', exact: ['/', '/saved-feed'], prefixes: ['/video/'] },
  { id: 'community', title: 'Community', prefixes: ['/community', '/chat', '/group-settings'] },
  { id: 'social', title: 'Social', prefixes: ['/social', '/user'] },
];

/** Sub pages that belong to a tool although their route does not start with the tool route. */
const TOOL_PREFIXES = {
  '/tools/notes': ['/tools/notes/'],
  '/tools/training-plan': ['/tools/training'],
  '/tools/recommendations': ['/tools/recommendations/'],
  '/tools/leitfragen': ['/tools/leitfragen/'],
  '/tools/daily-planner': ['/tools/daily-planner/'],
  '/tools/nutrition': ['/tools/nutrition/'],
  '/tools/habits': ['/tools/habits-collection'],
};

export function normalizePath(pathname) {
  if (!pathname || typeof pathname !== 'string') return '';
  const path = pathname.split('?')[0];
  return path.length > 1 ? path.replace(/\/$/, '') : path;
}

function startsWithSegment(path, prefix) {
  if (prefix.endsWith('/')) return path.startsWith(prefix);
  return path === prefix || path.startsWith(`${prefix}/`);
}

/** The tracked tool or area for a path, or null (e.g. tools overview, profile, settings). */
export function findTrackedForPath(pathname, tools) {
  const path = normalizePath(pathname);
  if (!path) return null;

  const tool = (tools ?? []).find((item) => {
    if (!item?.route || item.disabled) return false;
    const route = normalizePath(item.route);
    if (path === route) return true;
    return (TOOL_PREFIXES[route] ?? []).some((prefix) => path.startsWith(prefix));
  });
  if (tool) return { id: tool.id, title: tool.title ?? tool.id };

  const area = TRACKED_AREAS.find((item) =>
    (item.exact ?? []).includes(path) || (item.prefixes ?? []).some((prefix) => startsWithSegment(path, prefix)));
  return area ? { id: area.id, title: area.title } : null;
}
