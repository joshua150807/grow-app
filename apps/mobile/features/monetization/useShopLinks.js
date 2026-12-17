import { useEffect, useState } from 'react';

import { useMonetization } from './monetizationState';
import { getRecommendationShopLinks } from './services/monetizationApi';

// Amazon-Partnerlinks für die Empfehlungen (Monetarisierung M2). Die Links baut der Server
// (Partner-Tag, ASIN); die App zeigt sie nur, solange AFFILIATE_ENABLED an ist.
const EMPTY = Object.freeze({ disclosure: '', links: Object.freeze({}) });
const CACHE_MS = 30 * 60 * 1000;

let cached = null;
let cachedAt = 0;
let inflight = null;

export function loadShopLinks({ request = getRecommendationShopLinks, now = Date.now } = {}) {
  if (cached && now() - cachedAt < CACHE_MS) return Promise.resolve(cached);
  if (inflight) return inflight;
  inflight = request()
    .then((result) => {
      cached = result;
      cachedAt = now();
      return result;
    })
    .catch(() => cached ?? EMPTY)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function useShopLinks() {
  const { affiliate } = useMonetization();
  const [value, setValue] = useState(cached ?? EMPTY);

  useEffect(() => {
    if (!affiliate.enabled) {
      setValue(EMPTY);
      return undefined;
    }
    let active = true;
    loadShopLinks().then((result) => {
      if (active) setValue(result);
    });
    return () => { active = false; };
  }, [affiliate.enabled]);

  return affiliate.enabled ? value : EMPTY;
}

/** Test helper. */
export function resetShopLinksForTests() {
  cached = null;
  cachedAt = 0;
  inflight = null;
}
