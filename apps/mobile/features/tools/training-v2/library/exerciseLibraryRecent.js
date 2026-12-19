import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from '../../../../services/supabaseClient';

// "Zuletzt angesehen": the last opened exercise ids, kept on the device per account.

export const RECENT_LIMIT = 12;
const KEY_PREFIX = 'training-v2:library-recent:';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** New list with id in front (no duplicates, at most RECENT_LIMIT, invalid entries dropped). */
export function pushRecent(list, id) {
  const clean = (Array.isArray(list) ? list : []).filter((item) => typeof item === 'string' && UUID.test(item));
  if (typeof id !== 'string' || !UUID.test(id)) return clean.slice(0, RECENT_LIMIT);
  return [id, ...clean.filter((item) => item !== id)].slice(0, RECENT_LIMIT);
}

export function parseRecent(raw) {
  try {
    return pushRecent(JSON.parse(raw ?? '[]'), null);
  } catch {
    return [];
  }
}

async function storageKey() {
  const { data } = await supabase.auth.getSession();
  const userId = data?.session?.user?.id;
  return userId ? `${KEY_PREFIX}${encodeURIComponent(userId)}` : null;
}

export async function loadRecentExerciseIds() {
  try {
    const key = await storageKey();
    return key ? parseRecent(await AsyncStorage.getItem(key)) : [];
  } catch {
    return [];
  }
}

export async function rememberRecentExercise(id) {
  try {
    const key = await storageKey();
    if (!key) return;
    const next = pushRecent(parseRecent(await AsyncStorage.getItem(key)), id);
    await AsyncStorage.setItem(key, JSON.stringify(next));
  } catch {
    // "Zuletzt angesehen" is a convenience; storage errors are ignored.
  }
}
