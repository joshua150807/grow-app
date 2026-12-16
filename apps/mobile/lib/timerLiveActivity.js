import { logger } from './logger';

// Live Activity (Lock Screen + Dynamic Island) for the running timers: Satzpause and Deep Work.
// iOS only, and only from build 1.0.15 on: the layout module needs the native expo-widgets and
// Expo UI modules. On Android, on older builds (an OTA update must not crash them) and when the
// user turned Live Activities off, every call is a no-op and the timer notifications stay.

let factories;

function defaultLoader() {
  // Loaded lazily: requiring it registers the activity types and needs the native modules.
  return require('./timerLiveActivityLayout').timerLiveActivityFactories;
}

let loader = defaultLoader;

function getFactories() {
  if (factories !== undefined) return factories;
  try {
    factories = loader() ?? null;
  } catch (error) {
    logger.debug('[LiveActivity] unavailable:', error?.message ?? 'UNKNOWN');
    factories = null;
  }
  return factories;
}

// key -> { instance, signature }
const active = new Map();
// key -> promise of the last queued operation; calls for one timer run in order.
const queues = new Map();

function enqueue(key, task) {
  const previous = queues.get(key) ?? Promise.resolve();
  const next = previous.then(task).catch((error) => {
    logger.debug('[LiveActivity] failed:', error?.message ?? 'UNKNOWN');
  });
  queues.set(key, next);
  return next;
}

function instancesOf(factory) {
  try {
    return factory.getInstances?.() ?? [];
  } catch {
    return [];
  }
}

async function endQuietly(instance) {
  try {
    await instance?.end?.('immediate');
  } catch {
    // Already ended or dismissed by the user.
  }
}

export function buildTimerActivityProps(activity, endsAt) {
  return {
    title: String(activity.title ?? ''),
    subtitle: String(activity.subtitle ?? ''),
    doneTitle: String(activity.doneTitle ?? ''),
    doneSubtitle: String(activity.doneSubtitle ?? ''),
    symbol: String(activity.symbol ?? 'timer'),
    startedAt: Math.min(Number(activity.startedAt) || Date.now(), endsAt),
    endsAt,
  };
}

async function show(key, factory, props) {
  const signature = JSON.stringify(props);
  const staleDate = new Date(props.endsAt);
  const current = active.get(key);
  if (current?.signature === signature) return;

  if (current?.instance) {
    try {
      await current.instance.update(props, staleDate);
      active.set(key, { instance: current.instance, signature });
      return;
    } catch {
      // The user dismissed it, or iOS ended it: start a new one below.
      active.delete(key);
    }
  }

  // After an app restart the activity may still be on screen: take it over instead of
  // showing a second one, and end any extra copies.
  const [existing, ...extra] = instancesOf(factory);
  await Promise.all(extra.map(endQuietly));
  if (existing) {
    try {
      await existing.update(props, staleDate);
      active.set(key, { instance: existing, signature });
      return;
    } catch {
      await endQuietly(existing);
    }
  }

  const instance = factory.start(props, undefined, staleDate);
  active.set(key, { instance, signature });
}

async function hide(key, factory) {
  const current = active.get(key);
  active.delete(key);
  const instances = instancesOf(factory);
  if (current?.instance && !instances.includes(current.instance)) instances.push(current.instance);
  await Promise.all(instances.map(endQuietly));
}

/**
 * Shows, updates or (with `activity` = null) ends the Live Activity of one timer.
 * `activity`: { title, subtitle, doneTitle, doneSubtitle, symbol, startedAt } — the texts
 * after the end are shown once the countdown reaches 0, even while Grow is asleep.
 */
export function syncTimerLiveActivity(key, endsAt, activity) {
  const factory = getFactories()?.[key];
  if (!factory) return Promise.resolve();
  if (!activity || !Number.isFinite(endsAt) || endsAt <= Date.now()) {
    return enqueue(key, () => hide(key, factory));
  }
  const props = buildTimerActivityProps(activity, endsAt);
  return enqueue(key, () => show(key, factory, props));
}

/** True while a Live Activity for this timer is on screen (then the "läuft" notification is redundant). */
export function isTimerLiveActivityActive(key) {
  return active.has(key);
}

export function setTimerLiveActivityLoaderForTests(nextLoader) {
  loader = nextLoader ?? defaultLoader;
  factories = undefined;
  active.clear();
  queues.clear();
}
