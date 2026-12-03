import { useCallback, useEffect, useState } from 'react';

import { getFriends } from '../services/communityApi';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { useMountedRef } from './useMountedRef';

export function useFriendList() {
  const mountedRef = useMountedRef();
  const [friends, setFriends] = useState([]);
  const [loading, setLoading] = useState(true);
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
    void reload();
  }, [reload]);

  return { friends, loading, error, reload };
}
