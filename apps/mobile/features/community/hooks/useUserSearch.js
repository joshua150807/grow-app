import { useCallback, useEffect, useRef, useState } from 'react';

import { searchUsers } from '../services/communityApi';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { getSearchHint, normalizeSearchQuery } from '../utils/searchQuery';
import { useMountedRef } from './useMountedRef';

const DEBOUNCE_MS = 300;

export function useUserSearch() {
  const mountedRef = useMountedRef();
  const requestIdRef = useRef(0);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [searchedQuery, setSearchedQuery] = useState(null);

  useEffect(() => {
    const normalized = normalizeSearchQuery(query);
    const requestId = ++requestIdRef.current;

    if (!normalized) {
      setResults([]);
      setLoading(false);
      setError(null);
      setSearchedQuery(null);
      return undefined;
    }

    setLoading(true);
    const timeoutId = setTimeout(async () => {
      try {
        const users = await searchUsers(normalized);
        if (!mountedRef.current || requestId !== requestIdRef.current) return;
        setResults(users);
        setSearchedQuery(normalized);
        setError(null);
      } catch (err) {
        if (!mountedRef.current || requestId !== requestIdRef.current) return;
        setError(getCommunityErrorMessage(err, 'Suche fehlgeschlagen.'));
      } finally {
        if (mountedRef.current && requestId === requestIdRef.current) setLoading(false);
      }
    }, DEBOUNCE_MS);

    return () => clearTimeout(timeoutId);
  }, [mountedRef, query]);

  const updateResult = useCallback((userId, updater) => {
    setResults((current) => current.map((user) => (user.id === userId ? updater(user) : user)));
  }, []);

  return {
    query,
    setQuery,
    results,
    loading,
    error,
    hint: getSearchHint(query),
    searchedQuery,
    updateResult,
  };
}
