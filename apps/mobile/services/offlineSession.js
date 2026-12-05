import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from './supabaseClient';

function isUsableSession(session) {
  return Boolean(
    session
    && typeof session === 'object'
    && typeof session.refresh_token === 'string'
    && session.refresh_token
    && typeof session.user?.id === 'string'
    && session.user.id
  );
}

// Liest die von Supabase lokal gespeicherte Session, ohne Netzwerk.
// Wird nur genutzt, wenn getSession()/getUser() wegen fehlendem Netz scheitern
// (z. B. abgelaufenes Access Token, Refresh offline nicht möglich).
// Supabase löscht die Session bei Netzwerkfehlern nicht und erneuert sie selbst,
// sobald das Netz zurück ist.
export async function readStoredSession({ storage = AsyncStorage, client = supabase } = {}) {
  const storageKey = client?.auth?.storageKey;
  if (typeof storageKey !== 'string' || !storageKey) return null;

  try {
    const raw = await storage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const session = parsed?.currentSession ?? parsed;
    return isUsableSession(session) ? session : null;
  } catch {
    return null;
  }
}

export async function readStoredSessionUserId(options) {
  const session = await readStoredSession(options);
  return session?.user?.id ?? null;
}
