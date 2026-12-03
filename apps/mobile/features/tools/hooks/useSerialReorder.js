import { useCallback, useRef } from 'react';

import { enqueueOwnerScopedReorder } from '../services/reorderCoordinator';

export function useSerialReorder({ persist, reload, onError }) {
  const callbacksRef = useRef({ persist, reload, onError });
  callbacksRef.current = { persist, reload, onError };

  return useCallback((scope, payload) => {
    const callbacks = callbacksRef.current;
    return enqueueOwnerScopedReorder({
      scope,
      payload,
      persist: callbacks.persist,
      reload: (_error, ownerId, failedPayload) => callbacks.reload(ownerId, failedPayload),
      onError: callbacks.onError,
    });
  }, []);
}
