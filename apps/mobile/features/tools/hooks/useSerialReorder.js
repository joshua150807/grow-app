import { useCallback, useRef } from 'react';

import { enqueueOwnerScopedReorder } from '../services/reorderCoordinator';
import { blockIfOffline, createOfflineError } from '../../../lib/offline/offlineGuard';

export function useSerialReorder({ persist, reload, onError }) {
  const callbacksRef = useRef({ persist, reload, onError });
  callbacksRef.current = { persist, reload, onError };

  return useCallback((scope, payload) => {
    const callbacks = callbacksRef.current;
    // Offline nicht speichern (und nicht neu laden, das scheitert ebenfalls):
    // Der Banner zeigt „Änderungen gerade nicht möglich“.
    if (blockIfOffline()) {
      callbacks.onError?.(createOfflineError());
      return Promise.resolve(false);
    }
    return enqueueOwnerScopedReorder({
      scope,
      payload,
      persist: callbacks.persist,
      reload: (_error, ownerId, failedPayload) => callbacks.reload(ownerId, failedPayload),
      onError: callbacks.onError,
    });
  }, []);
}
