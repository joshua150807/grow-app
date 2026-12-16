import { useCallback, useEffect, useState } from 'react';

import { getFriends } from '../services/communityApi';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { useMountedRef } from './useMountedRef';

/** `enabled: false` skips loading (C4 admin create screen has no invitations). */
export function useFriendList({ enabled = true } = {}) {
  const mountedRef = useMountedRef();
  const [friends, setFriends] = useState([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await getFriends();
      if (mountedRef.current) setFriends(next);
    } catch (err) {
      if (mountedRef.current) setError(getCommunityErrorMessage(err, 'Freunde konnten nicht geladen werden.'));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [mountedRef]);

  useEffect(() => {
    if (enabled) void reload();
  }, [enabled, reload]);

  return { friends, loading, error, reload };
}
