import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { creatorErrorMessage, getCreatorMe, isCreatorUnavailableError } from '../services/creatorApi';

/**
 * Creator status of the signed-in person, reloaded whenever the screen gets focus.
 * available: false when the API has creators switched off (CREATOR_ENABLED), null while unknown.
 */
export function useCreatorMe({ enabled = true } = {}) {
  const [me, setMe] = useState(null);
  const [available, setAvailable] = useState(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState(null);
  const requestRef = useRef(0);

  const reload = useCallback(async () => {
    if (!enabled) return;
    const requestId = ++requestRef.current;
    setLoading(true);
    setError(null);
    try {
      const next = await getCreatorMe();
      if (requestId !== requestRef.current) return;
      setMe(next);
      setAvailable(true);
    } catch (err) {
      if (requestId !== requestRef.current) return;
      if (isCreatorUnavailableError(err)) setAvailable(false);
      else setError(creatorErrorMessage(err, 'Dein Creator-Status konnte nicht geladen werden.'));
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [enabled]);

  useFocusEffect(useCallback(() => { void reload(); }, [reload]));

  return { me, available, loading, error, reload };
}
