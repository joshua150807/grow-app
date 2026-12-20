// Which training is open in the background while the user looks at another tab (e.g. the feed
// during a Satzpause). The training screen registers itself; the tab layout shows a small bar
// with the rest timer that leads back into the same, still open training.

let state = null;
const listeners = new Set();

function emit() {
  listeners.forEach((listener) => listener(state));
}

/** active: { unitName, restEndsAt: number | null, returnToTraining: () => void } */
export function setActiveTraining(active) {
  state = active ? { ...active } : null;
  emit();
}

export function updateActiveTraining(patch) {
  if (!state) return;
  state = { ...state, ...patch };
  emit();
}

export function clearActiveTraining(returnToTraining) {
  // Only the screen that registered may clear (a newer screen may have taken over).
  if (state && returnToTraining && state.returnToTraining !== returnToTraining) return;
  state = null;
  emit();
}

export function getActiveTraining() {
  return state;
}

export function subscribeActiveTraining(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const TRAINING_SESSION_PATH = '/tools/training-v2-session-active';
