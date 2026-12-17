// Taps on a Home Screen widget open growapp://widget/<name> (homeWidgetsLayout.ios.js).
// app/+native-intent.js parks the target here instead of letting the router open the URL
// itself: the tab layout picks it up once the user is signed in and pushes the screen on top
// of the tabs, like a tapped push notification (useWidgetLinkRouting).

export const WIDGET_LINK_ROUTES = Object.freeze({
  habits: '/tools/habits',
  training: '/tools/training-v2-my-training',
  points: '/tools/grow-coin',
  steps: { pathname: '/profile/statistics/[tool]', params: { tool: 'steps', period: 'day' } },
});

const WIDGET_LINK_RE = /^(?:growapp:\/\/|\/)widget\/([a-z-]+)\/?(?:[?#].*)?$/i;

/** The widget name of a widget link, or null for every other URL. */
export function parseWidgetLink(url) {
  if (typeof url !== 'string') return null;
  const match = url.trim().match(WIDGET_LINK_RE);
  return match ? match[1].toLowerCase() : null;
}

let pending = null;
const listeners = new Set();

export function queueWidgetLink(name) {
  if (!Object.prototype.hasOwnProperty.call(WIDGET_LINK_ROUTES, name)) return false;
  pending = name;
  listeners.forEach((listener) => listener());
  return true;
}

/** Returns the route of the parked widget link once, or null. */
export function takePendingWidgetRoute() {
  const name = pending;
  pending = null;
  return name ? WIDGET_LINK_ROUTES[name] : null;
}

export function subscribeWidgetLinks(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
