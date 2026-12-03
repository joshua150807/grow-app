import { router } from 'expo-router';

import { supabase } from './supabaseClient';
import { isNetworkError } from '../lib/offline/networkErrors';

let logoutPromise = null;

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

export function logoutCurrentUser({ beforeSignOut } = {}) {
  if (logoutPromise) return logoutPromise;

  beforeSignOut?.();

  const operation = (async () => {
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
