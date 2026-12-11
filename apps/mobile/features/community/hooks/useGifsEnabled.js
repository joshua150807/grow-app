import { useEffect, useState } from 'react';

import { getGifStatus } from '../services/conversationApi';

// B6: whether the backend has a GIPHY key. Cached for the app session (10 min) so every chat
// opening does not ask again; errors count as "off" and are retried on the next opening.
const CACHE_MS = 10 * 60 * 1000;
let cached = null; // { enabled, at }
let pending = null;

function loadStatus() {
  if (cached && Date.now() - cached.at < CACHE_MS) return Promise.resolve(cached.enabled);
  if (!pending) {
    pending = getGifStatus()
      .then((status) => {
        cached = { enabled: status.enabled, at: Date.now() };
        return status.enabled;
      })
      .catch(() => false)
      .finally(() => { pending = null; });
  }
  return pending;
}

export default function useGifsEnabled(active = true) {
  const [enabled, setEnabled] = useState(() => (cached ? cached.enabled : false));
  useEffect(() => {
    if (!active) return undefined;
    let alive = true;
    loadStatus().then((value) => { if (alive) setEnabled(value); });
    return () => { alive = false; };
  }, [active]);
  return enabled;
}
