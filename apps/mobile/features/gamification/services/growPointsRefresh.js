// Keeps the Grow Points balance fresh without polling.
//
// The balance is reloaded only when something can actually have changed it:
// - right after an action that awards points (an event from growPointsEvents), with bursts
//   (e.g. a toast and a wallet event for the same action) merged into one request;
// - when a screen that shows the balance gets focus or the app comes back to the foreground,
//   at most once per FOCUS_MIN_INTERVAL_MS.
// There is no timer that keeps loading in the background.

export const EVENT_DEBOUNCE_MS = 600;
export const FOCUS_MIN_INTERVAL_MS = 20_000;

export function createGrowPointsRefresher({
  reload,
  now = Date.now,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  debounceMs = EVENT_DEBOUNCE_MS,
  minFocusIntervalMs = FOCUS_MIN_INTERVAL_MS,
} = {}) {
  let lastReloadAt = 0;
  let timer = null;
  let running = false;

  async function run() {
    timer = null;
    if (running) return;
    running = true;
    lastReloadAt = now();
    try {
      await reload?.();
    } catch {
      // A failed refresh keeps the last balance; the next event or focus tries again.
    } finally {
      running = false;
    }
  }

  return {
    /** After an award: reload soon, merging events that arrive close together. */
    afterAward() {
      if (timer) clearTimer(timer);
      timer = setTimer(run, debounceMs);
    },
    /** On focus / foreground: reload only if the last reload is a while ago. */
    onFocus() {
      if (timer || running) return false;
      if (now() - lastReloadAt < minFocusIntervalMs) return false;
      void run();
      return true;
    },
    cancel() {
      if (timer) clearTimer(timer);
      timer = null;
    },
  };
}

// One shared refresher for the whole app (set up by GrowPointsToast, used by screens).
let shared = null;

export function setSharedGrowPointsRefresher(refresher) {
  shared = refresher;
}

export function refreshGrowPointsOnFocus() {
  return shared?.onFocus() ?? false;
}
