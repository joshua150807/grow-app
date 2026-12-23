import { router } from 'expo-router';

import { supabase } from './supabaseClient';
import { isNetworkError } from '../lib/offline/networkErrors';

let logoutPromise = null;
const beforeSignOutTasks = new Set();
export const BEFORE_SIGN_OUT_TIMEOUT_MS = 3000;

async function removeLocalSession() {
  try {
    // _removeSession löscht die gespeicherte Session und sendet SIGNED_OUT an
    // alle onAuthStateChange-Listener (Root-Layout leert dann den Tool-Cache).
    if (typeof supabase.auth._removeSession === 'function') {
      await supabase.auth._removeSession();
      return null;
    }
    const fallbackError = new Error('Lokales Abmelden ist nicht verfügbar.');
    fallbackError.code = 'LOCAL_SIGN_OUT_UNAVAILABLE';
    return fallbackError;
  } catch (removeError) {
    return removeError;
  }
}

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

    let { error } = await supabase.auth.signOut();

    // Offline kann der Server die Session nicht widerrufen (auch scope 'local'
    // ruft /logout auf). Dann lokal abmelden, statt den Nutzer festzuhalten.
    // Der Refresh-Token bleibt serverseitig gültig, bis er abläuft.
    if (error && isNetworkError(error)) {
      error = await removeLocalSession();
    }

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

/**
 * After the account was deleted on the server the session cannot be revoked there any more:
 * only remove it locally and go to the login screen.
 */
export async function endSessionAfterAccountDeletion() {
  const error = await removeLocalSession();
  if (error) {
    // Fallback: signOut still clears the local session even when the server rejects the call.
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
  }
  router.replace('/login');
}

