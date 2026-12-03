import { router } from 'expo-router';

import { supabase } from './supabaseClient';

let logoutPromise = null;
const beforeSignOutTasks = new Set();
export const BEFORE_SIGN_OUT_TIMEOUT_MS = 3000;

/**
 * Registers async work that must run while the session is still valid (e.g. removing this
 * device's push token). Returns an unregister function.
 */
export function registerBeforeSignOutTask(task) {
  beforeSignOutTasks.add(task);
  return () => {
    beforeSignOutTasks.delete(task);
  };
}

async function runBeforeSignOutTasks(timeoutMs) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(resolve, timeoutMs);
  });
  const tasks = Promise.allSettled([...beforeSignOutTasks].map((task) => Promise.resolve().then(task)));
  try {
    // Logout must never hang on optional cleanup.
    await Promise.race([tasks, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export function logoutCurrentUser({ beforeSignOut, taskTimeoutMs = BEFORE_SIGN_OUT_TIMEOUT_MS } = {}) {
  if (logoutPromise) return logoutPromise;

  beforeSignOut?.();

  const operation = (async () => {
    // Without registered tasks sign-out starts synchronously, exactly as before.
    if (beforeSignOutTasks.size > 0) await runBeforeSignOutTasks(taskTimeoutMs);

    const { error } = await supabase.auth.signOut();

    if (error) throw error;

    router.replace('/login');
  })();

  logoutPromise = operation;
  operation.then(
    () => { if (logoutPromise === operation) logoutPromise = null; },
    () => { if (logoutPromise === operation) logoutPromise = null; },
  );

  return operation;
}
