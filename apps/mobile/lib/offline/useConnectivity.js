import { useSyncExternalStore } from 'react';

import { getConnectivitySnapshot, subscribeConnectivity } from './connectivity.js';

export function useIsOffline() {
  return useSyncExternalStore(
    subscribeConnectivity,
    () => getConnectivitySnapshot().isOffline,
    () => false,
  );
}
