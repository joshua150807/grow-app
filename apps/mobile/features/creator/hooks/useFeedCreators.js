import { useEffect, useRef, useState } from 'react';

import { logger } from '../../../lib/logger';
import { isCreatorUnavailableError, lookupFeedCreators } from '../services/creatorApi';

export const FEED_CREATOR_BATCH = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ids of videos not asked for yet, valid for the API (uuid), in feed order. */
export function pendingCreatorLookups(videos, checked) {
  const seen = new Set();
  const ids = [];
  for (const video of videos ?? []) {
    const id = video?.id;
    if (typeof id !== 'string' || !UUID.test(id) || checked.has(id) || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

/**
 * Creator-System: { [videoId]: { id, username, avatarUrl } } for creator videos in the feed.
 * Asks once per video in batches; stops for good when the API has creators switched off.
 */
export function useFeedCreators(videos) {
  const [creators, setCreators] = useState({});
  const checkedRef = useRef(new Set());
  const disabledRef = useRef(false);

  useEffect(() => {
    if (disabledRef.current) return undefined;
    const ids = pendingCreatorLookups(videos, checkedRef.current);
    if (ids.length === 0) return undefined;
    ids.forEach((id) => checkedRef.current.add(id));
    let cancelled = false;
    (async () => {
      for (let start = 0; start < ids.length; start += FEED_CREATOR_BATCH) {
        const batch = ids.slice(start, start + FEED_CREATOR_BATCH);
        try {
          const found = await lookupFeedCreators(batch);
          if (cancelled) {
            // Not stored: let the next run ask again for this batch and the rest.
            ids.slice(start).forEach((id) => checkedRef.current.delete(id));
            return;
          }
          if (found.length > 0) {
            setCreators((current) => {
              const next = { ...current };
              found.forEach((entry) => { next[entry.videoId] = entry.creator; });
              return next;
            });
          }
        } catch (error) {
          if (isCreatorUnavailableError(error)) {
            disabledRef.current = true;
            return;
          }
          batch.forEach((id) => checkedRef.current.delete(id));
          logger.warn('Creator-Infos konnten nicht geladen werden:', error?.code ?? 'UNKNOWN');
          return;
        }
      }
    })();
    return () => { cancelled = true; };
  }, [videos]);

  return creators;
}
