import { useCallback, useRef, useState } from 'react';

import { getChallenges } from '../services/challengeApi';
import { getCommunityErrorMessage, isCommunityUnavailableError } from '../utils/communityErrors';
import { useMountedRef } from './useMountedRef';

const EMPTY = { invites: [], active: [], discover: [] };

/**
 * C2: the three lists of the challenges tab. `unavailable` is true while the backend has no
 * challenge routes yet (older API), the tab then shows a "bald verfügbar" card.
 */
export function useChallengeLists() {
  const mountedRef = useMountedRef();
  const [lists, setLists] = useState(EMPTY);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(null);
  const [unavailable, setUnavailable] = useState(false);
  const requestRef = useRef(0);

  const reload = useCallback(async ({ silent = false } = {}) => {
    const request = ++requestRef.current;
    if (!silent) setLoading(true);
    try {
      const [invites, active, discover] = await Promise.all([
        getChallenges('invites'),
        getChallenges('active'),
        getChallenges('discover'),
      ]);
      if (!mountedRef.current || request !== requestRef.current) return;
      setLists({ invites, active, discover });
      setError(null);
      setUnavailable(false);
      setLoaded(true);
    } catch (err) {
      if (!mountedRef.current || request !== requestRef.current) return;
      if (isCommunityUnavailableError(err)) setUnavailable(true);
      else setError(getCommunityErrorMessage(err, 'Challenges konnten nicht geladen werden.'));
    } finally {
      if (mountedRef.current && request === requestRef.current) setLoading(false);
    }
  }, [mountedRef]);

  /** Local update after join/decline so the card moves at once; a silent reload follows. */
  const removeInvite = useCallback((id) => {
    setLists((current) => ({ ...current, invites: current.invites.filter((item) => item.id !== id) }));
  }, []);

  return { ...lists, loading, loaded, error, setError, unavailable, reload, removeInvite };
}
