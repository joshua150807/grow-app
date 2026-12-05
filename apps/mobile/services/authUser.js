import { supabase } from './supabaseClient';
import { isNetworkError } from '../lib/offline/networkErrors';
import { isOfflineNow } from '../lib/offline/connectivity';
import { readStoredSession } from './offlineSession';

export async function getCurrentUser() {
  // Bereits als offline erkannt: nicht erst ~30 s auf den Supabase-Refresh-
  // Retry warten, sondern direkt die lokal gespeicherte Session nutzen.
  if (isOfflineNow()) {
    const storedSession = await readStoredSession();
    if (storedSession?.user) return storedSession.user;
  }

  let result;

  try {
    result = await supabase.auth.getUser();
  } catch (error) {
    if (!isNetworkError(error)) throw error;
    result = { data: {}, error };
  }

  const {
    data: { user } = {},
    error,
  } = result;

  if (error) {
    // Offline: lokal gespeicherte Session verwenden, damit nutzergebundene
    // Caches auffindbar bleiben. Die DB schützt weiterhin RLS; offline
    // erreicht ohnehin kein Request den Server.
    if (isNetworkError(error)) {
      const storedSession = await readStoredSession();
      if (storedSession?.user) return storedSession.user;
    }

    throw error;
  }

  return user ?? null;
}

export async function getCurrentUserId() {
  const user = await getCurrentUser();
  return user?.id ?? null;
}

export async function requireCurrentUserId(message = 'Nicht eingeloggt.') {
  const userId = await getCurrentUserId();

  if (!userId) {
    throw new Error(message);
  }

  return userId;
}
