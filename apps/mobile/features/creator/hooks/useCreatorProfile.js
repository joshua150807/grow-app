import { useCallback, useEffect, useRef, useState } from 'react';

import { getCreatorVideos, isCreatorUnavailableError } from '../services/creatorApi';

/**
 * Is this person an approved creator? Drives the badge on the name and the "Videos" tab.
 * Quietly false when creators are switched off (404), on errors or when blocked.
 */
export function useCreatorProfile(userId) {
  const [isCreator, setIsCreator] = useState(false);
  // false once the API answers 404 (creators switched off): hides the "Creator werden" entry.
  const [available, setAvailable] = useState(null);
  const requestRef = useRef(0);

  const reload = useCallback(async () => {
    if (!userId) { setIsCreator(false); return; }
    const requestId = ++requestRef.current;
    try {
      const result = await getCreatorVideos(userId);
      if (requestId !== requestRef.current) return;
      setIsCreator(result.isCreator);
      setAvailable(true);
    } catch (error) {
      if (requestId !== requestRef.current) return;
      setIsCreator(false);
      if (isCreatorUnavailableError(error)) setAvailable(false);
    }
  }, [userId]);

  useEffect(() => { void reload(); }, [reload]);

  return { isCreator, available, reload };
}
