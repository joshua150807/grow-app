import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { getSocialSettings } from './services/socialApi';

// The Social-Profil has no build flag (every feature ships in every build). The API's
// SOCIAL_ENABLED is the switch: while it is off, every /v1/social route answers 404 NOT_FOUND and
// the app keeps the classic profile. The last answer is stored so the profile tab does not jump
// between layouts on start; it is refreshed in the background.
const STORAGE_KEY = 'grow.social.available.v1';

let available = null;
let loadedFromStorage = false;
let inflight = null;
const listeners = new Set();

function publish(next) {
  if (available === next) return;
  available = next;
  listeners.forEach((listener) => listener(next));
  AsyncStorage.setItem(STORAGE_KEY, next ? '1' : '0').catch(() => {});
}

export function isSocialUnavailableError(error) {
  return error?.status === 404 && error?.code === 'NOT_FOUND';
}

async function loadStored() {
  if (loadedFromStorage) return;
  loadedFromStorage = true;
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    if (available === null && (stored === '1' || stored === '0')) {
      available = stored === '1';
      listeners.forEach((listener) => listener(available));
    }
  } catch {
    // Storage is only a start hint.
  }
}

/** Asks the API once at a time. Network or auth errors keep the last known state. */
export function refreshSocialAvailability({ request = getSocialSettings } = {}) {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      await request();
      publish(true);
    } catch (error) {
      if (isSocialUnavailableError(error)) publish(false);
    } finally {
      inflight = null;
    }
    return available;
  })();
  return inflight;
}

export function getSocialAvailability() {
  return available;
}

/** true / false, or null while unknown (first start, no answer yet). */
export function useSocialAvailability({ refresh = true } = {}) {
  const [value, setValue] = useState(available);

  useEffect(() => {
    listeners.add(setValue);
    setValue(available);
    void loadStored();
    if (refresh) void refreshSocialAvailability();
    return () => { listeners.delete(setValue); };
  }, [refresh]);

  return value;
}

/** Test helper. */
export function resetSocialAvailabilityForTests() {
  available = null;
  loadedFromStorage = false;
  inflight = null;
  listeners.clear();
}
