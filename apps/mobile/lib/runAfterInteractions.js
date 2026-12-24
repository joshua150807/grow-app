// Replacement for InteractionManager.runAfterInteractions, which React Native 0.88 (Expo SDK 58)
// removed: in release builds the import is undefined and calling it crashes the screen.
// Runs the task once the JS thread is idle (at the latest after `timeout` ms).
// Returns { cancel } like the old API.
export function runAfterInteractions(task, { timeout = 500 } = {}) {
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    task();
  };
  if (typeof globalThis.requestIdleCallback === 'function') {
    const id = globalThis.requestIdleCallback(run, { timeout });
    return {
      cancel() {
        done = true;
        globalThis.cancelIdleCallback?.(id);
      },
    };
  }
  const id = setTimeout(run, 0);
  return {
    cancel() {
      done = true;
      clearTimeout(id);
    },
  };
}
