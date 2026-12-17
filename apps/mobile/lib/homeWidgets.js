import { logger } from './logger';
import { SIGNED_OUT_WIDGET_PROPS } from './homeWidgetsData';

// Pushes data to the Home Screen widgets (homeWidgetsLayout.ios.js). iOS only, and only from
// the build that ships the widget extension: on Android and on older builds (an OTA update must
// not crash them) every call is a no-op.

export const HOME_WIDGET_KEYS = ['habits', 'steps', 'points', 'training'];

let widgets;

function defaultLoader() {
  // Loaded lazily: requiring it registers the widget layouts and needs the native modules.
  return require('./homeWidgetsLayout').homeWidgets;
}

let loader = defaultLoader;

function getWidgets() {
  if (widgets !== undefined) return widgets;
  try {
    widgets = loader() ?? null;
  } catch (error) {
    logger.debug('[HomeWidgets] unavailable:', error?.message ?? 'UNKNOWN');
    widgets = null;
  }
  return widgets;
}

export function areHomeWidgetsAvailable() {
  return getWidgets() !== null;
}

// The last data sent per widget, so unchanged data does not wake WidgetKit again (iOS limits
// how often widgets reload).
const lastSent = new Map();

function send(key, payload, apply) {
  const widget = getWidgets()?.[key];
  if (!widget) return false;
  const signature = JSON.stringify(payload);
  if (lastSent.get(key) === signature) return true;
  try {
    apply(widget);
    lastSent.set(key, signature);
    return true;
  } catch (error) {
    logger.debug('[HomeWidgets] update failed:', key, error?.message ?? 'UNKNOWN');
    return false;
  }
}

/** Shows fixed props until the next update. */
export function setHomeWidgetSnapshot(key, props) {
  return send(key, { props }, (widget) => widget.updateSnapshot(props));
}

/** Shows each entry from its date on; entries: [{ date: Date, props }]. */
export function setHomeWidgetTimeline(key, entries) {
  const list = (entries ?? []).filter((entry) => entry?.date instanceof Date && entry.props);
  if (list.length === 0) return false;
  // The first entry's date is "now" and changes every call; compare the data and later dates only.
  const signature = list.map((entry, index) => ({ at: index === 0 ? 0 : entry.date.getTime(), props: entry.props }));
  return send(key, signature, (widget) => widget.updateTimeline(list));
}

/** Signed out: no personal data may stay on the Home Screen. */
export function clearHomeWidgets() {
  for (const key of HOME_WIDGET_KEYS) setHomeWidgetSnapshot(key, SIGNED_OUT_WIDGET_PROPS);
}

export function setHomeWidgetsLoaderForTests(nextLoader) {
  loader = nextLoader ?? defaultLoader;
  widgets = undefined;
  lastSent.clear();
}
