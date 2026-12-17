import { parseWidgetLink, queueWidgetLink } from '../lib/widgetLinks';

// Every URL that opens the app passes here first (expo-router). Only Home Screen widget links
// are taken over: their target is parked and opened by the tab layout (lib/widgetLinks.js).
// On a cold start the app starts at '/' as usual (login or tabs); while running, the router
// does not navigate for them at all. All other URLs (auth links, etc.) pass through unchanged.
export function redirectSystemPath({ path, initial }) {
  try {
    const widget = parseWidgetLink(path);
    if (!widget) return path;
    queueWidgetLink(widget);
    return initial ? '/' : null;
  } catch {
    return initial ? '/' : path;
  }
}
