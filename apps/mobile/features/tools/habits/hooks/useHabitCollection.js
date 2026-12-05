import { useCallback, useEffect, useRef, useState } from 'react';
import { getHabitCollection } from '../services/habitCollections';
import { getCompletionsForDate } from '../services/habits';
import { getCurrentUserId } from '../../../../services/authUser';
import { supabase } from '../../../../services/supabaseClient';
import { getDateForDayIndex, getTodayIndex } from '../utils/habitUtils';
import { getPreloadedToolData } from '../../../../lib/preloadedTools';
import {
  offlineAwareLoadMessage,
  shouldKeepCachedDataOnError,
} from '../../../../lib/offline/offlineGuard';
import { getHabitCompletionsCacheKey } from '../services/habitCache';

// Offline-Fallback: die Sammlung aus der gespeicherten Sammlungsliste.
function findCachedCollection(ownerId, collectionId) {
  if (!ownerId || !collectionId) return null;
  const list = getPreloadedToolData(`collections:${ownerId}:list`);
  if (!Array.isArray(list)) return null;
  return normalizeCollection(list.find(item => item?.id === collectionId));
}
import { useSerialReorder } from '../../hooks/useSerialReorder';
import { reorderHabitCollection } from '../../services/toolOrder';
import { weaveOpenSubsequence } from '../../utils/reorderMath';

function normalizeCollection(payload) {
  if (!payload || !payload.id) return null;
  return {
    id: payload.id,
    user_id: payload.user_id,
    name: typeof payload.name === 'string' ? payload.name : '',
    days: Array.isArray(payload.days) ? payload.days : [],
    version: Number(payload.version) || 1,
    created_at: payload.created_at,
    updated_at: payload.updated_at,
    members: Array.isArray(payload.members) ? payload.members : [],
  };
}

function normalizeIds(ids) {
  if (!Array.isArray(ids)) return [];
  return Array.from(new Set(ids.filter(Boolean)));
}

export function useHabitCollection(collectionId) {
  const safeCollectionId = typeof collectionId === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(collectionId)
    ? collectionId
    : null;
  const [collection, setCollection] = useState(null);
  const [completedIds, setCompletedIds] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const mountedRef = useRef(true);
  const ownerRef = useRef(null);
  const loadRequestRef = useRef(0);
  const completionRequestRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    let authSequence = 0;

    const initOwner = async () => {
      const sequence = ++authSequence;
      try {
        const userId = await getCurrentUserId();
        if (!mountedRef.current || sequence !== authSequence) return;
        ownerRef.current = userId;
        if (!userId || !safeCollectionId) {
          setCollection(null);
          if (!safeCollectionId) setLoadError('Ungültige Sammlung.');
          setLoading(false);
          return;
        }
        await loadCollection();
        await loadCompletions();
      } catch (_error) {
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    };

    const { data: { subscription } = {} } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        // Offline mit abgelaufenem Token kommt INITIAL_SESSION ohne Session,
        // obwohl der Nutzer eingeloggt bleibt (siehe resolveInitialOwner).
        if (event === 'INITIAL_SESSION' && !session) return;
        authSequence += 1;
        if (!mountedRef.current) return;
        const nextOwnerId = session?.user?.id ?? null;
        if (ownerRef.current !== nextOwnerId) {
          loadRequestRef.current += 1;
          completionRequestRef.current += 1;
          setCollection(null);
          setCompletedIds(new Set());
        }
        ownerRef.current = nextOwnerId;
        if (!nextOwnerId || !safeCollectionId) {
          if (!safeCollectionId) setLoadError('Ungültige Sammlung.');
          setLoading(false);
          return;
        }
        setLoading(true);
        await loadCollection();
        await loadCompletions();
      }
    );

    initOwner();

    return () => {
      mountedRef.current = false;
      authSequence += 1;
      loadRequestRef.current += 1;
      completionRequestRef.current += 1;
      subscription?.unsubscribe?.();
    };
  }, [safeCollectionId]);

  const loadCollection = useCallback(async () => {
    if (!safeCollectionId || !ownerRef.current) return;

    const requestId = ++loadRequestRef.current;
    if (mountedRef.current) setLoadError(null);

    try {
      const data = normalizeCollection(await getHabitCollection(safeCollectionId));
      if (!mountedRef.current || requestId !== loadRequestRef.current) return;
      setCollection(data);
    } catch (error) {
      if (mountedRef.current && requestId === loadRequestRef.current) {
        const cached = findCachedCollection(ownerRef.current, safeCollectionId);
        if (shouldKeepCachedDataOnError(error, cached != null)) {
          setCollection(cached);
        } else {
          setLoadError(offlineAwareLoadMessage(error, 'Sammlung konnte nicht geladen werden.'));
        }
      }
    } finally {
      if (mountedRef.current && requestId === loadRequestRef.current) {
        setLoading(false);
      }
    }
  }, [safeCollectionId]);

  const loadCompletions = useCallback(async () => {
    if (!safeCollectionId || !ownerRef.current) return;

    const selectedDate = getDateForDayIndex(getTodayIndex());
    const requestId = ++completionRequestRef.current;

    try {
      const ids = normalizeIds(await getCompletionsForDate(selectedDate, ownerRef.current));
      if (!mountedRef.current || requestId !== completionRequestRef.current) return;
      setCompletedIds(new Set(ids));
    } catch (error) {
      // Offline: gespeicherten Tagesfortschritt anzeigen, sonst still bleiben.
      const cachedIds = getPreloadedToolData(
        getHabitCompletionsCacheKey(ownerRef.current, selectedDate)
      );
      if (
        shouldKeepCachedDataOnError(error, Array.isArray(cachedIds))
        && mountedRef.current
        && requestId === completionRequestRef.current
      ) {
        setCompletedIds(new Set(normalizeIds(cachedIds)));
      }
    }
  }, [safeCollectionId]);

  const reloadCompletions = useCallback(async () => {
    await loadCompletions();
  }, [loadCompletions]);

  const enqueueReorder = useSerialReorder({
    persist: (payload, expectedUserId) => reorderHabitCollection(
      payload.collectionId,
      payload.orderedIds,
      { expectedUserId },
    ),
    reload: () => loadCollection(),
    onError: () => {
      if (mountedRef.current) setLoadError('Reihenfolge konnte nicht gespeichert werden.');
    },
  });

  const reorderMembers = useCallback((orderedOpenHabits, completedHabitIds) => {
    if (!collection || !ownerRef.current) return;
    const openIds = orderedOpenHabits.map(habit => habit.id);
    const orderedIds = weaveOpenSubsequence(
      collection.members.map(member => member.habit_id),
      openIds,
      completedHabitIds,
    );
    const memberById = new Map(collection.members.map(member => [member.habit_id, member]));
    setCollection(current => current ? {
      ...current,
      members: orderedIds.map((habitId, position) => ({ ...memberById.get(habitId), position })),
    } : current);
    void enqueueReorder(`habit-collection:${collection.id}`, {
      collectionId: collection.id,
      orderedIds,
    });
  }, [collection, enqueueReorder]);

  return {
    collection,
    completedIds,
    loading,
    loadError,
    loadCollection,
    reloadCompletions,
    reorderMembers,
  };
}
