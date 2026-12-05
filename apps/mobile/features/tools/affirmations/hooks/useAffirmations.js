import { logger } from '../../../../lib/logger';
import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import {
  getAffirmations,
  createAffirmation,
  updateAffirmation,
  setAffirmationRepeated,
  deleteAffirmation,
} from '../services/affirmations';
import { getTodayIsoDate } from '../utils/affirmationUtils';
import { getPreloadedToolData, setPreloadedToolData } from '../../../../lib/preloadedTools';
import {
  blockIfOffline,
  offlineAwareLoadMessage,
  offlineAwareMessage,
  OFFLINE_WRITE_MESSAGE,
  shouldKeepCachedDataOnError,
} from '../../../../lib/offline/offlineGuard';
import { reorderAffirmations } from '../../services/toolOrder';
import { useSerialReorder } from '../../hooks/useSerialReorder';
import { compareManualOrder } from '../../utils/manualOrder';
import { getCurrentUserId } from '../../../../services/authUser';

function sortAffirmations(items) {
  return [...items].sort(compareManualOrder);
}

export function useAffirmations() {
  const preloadedAffirmations = getPreloadedToolData('affirmations');
  const [affirmations, setAffirmations] = useState(() => preloadedAffirmations ?? []);
  const [loading, setLoading] = useState(!preloadedAffirmations);
  const [loadError, setLoadError] = useState(null);
  const [actionError, setActionError] = useState(null);

  const hasLoadedOnceRef = useRef(Boolean(preloadedAffirmations));

  const loadAffirmations = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setLoadError(null);

    try {
      const data = await getAffirmations();
      const sorted = sortAffirmations(data);
      setAffirmations(sorted);
      setPreloadedToolData('affirmations', sorted);
      hasLoadedOnceRef.current = true;
    } catch (error) {
      logger.debug('[Affirmations] Load failed:', error);
      // Offline mit gespeichertem Stand: Liste stehen lassen, kein Fehlerzustand.
      if (!shouldKeepCachedDataOnError(error, getPreloadedToolData('affirmations') != null)) {
        setLoadError(offlineAwareLoadMessage(error, 'Affirmationen konnten nicht geladen werden.'));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadAffirmations({ silent: hasLoadedOnceRef.current });
    }, [loadAffirmations])
  );

  const reloadReorderScope = useCallback(async (ownerId) => {
    const sorted = sortAffirmations(await getAffirmations());
    if (await getCurrentUserId() !== ownerId) return;
    setAffirmations(sorted);
    setPreloadedToolData('affirmations', sorted);
  }, []);

  const enqueueReorder = useSerialReorder({
    persist: (orderedIds, ownerId) => reorderAffirmations(orderedIds, { expectedUserId: ownerId }),
    reload: reloadReorderScope,
    onError: () => setActionError('Reihenfolge konnte nicht gespeichert werden.'),
  });

  const reorder = useCallback((items) => {
    const nextItems = items.map((item, index) => ({ ...item, sort_position: index }));
    setAffirmations(nextItems);
    setPreloadedToolData('affirmations', nextItems);
    void enqueueReorder('affirmations', items.map(item => item.id));
  }, [enqueueReorder]);

  const addAffirmation = useCallback(async ({ text, category }) => {
    try {
      const created = await createAffirmation({ text, category });
      if (created) {
        setAffirmations((current) => {
          const nextItems = [created, ...current];
          setPreloadedToolData('affirmations', nextItems);
          return nextItems;
        });
      }
      return created;
    } catch (error) {
      logger.debug('[Affirmations] Create failed:', error);
      setActionError(offlineAwareMessage(error, 'Affirmation konnte nicht gespeichert werden.'));
      throw error;
    }
  }, []);

  const editAffirmation = useCallback(async (id, payload) => {
    if (blockIfOffline()) {
      setActionError(OFFLINE_WRITE_MESSAGE);
      // Aufrufer erwarten bei Fehlern ein throw (Modal bleibt offen).
      throw Object.assign(new Error(OFFLINE_WRITE_MESSAGE), { code: 'OFFLINE' });
    }
    const previous = affirmations;

    setAffirmations((current) => {
      const nextItems = current.map((item) =>
        item.id === id
          ? { ...item, ...payload, updated_at: new Date().toISOString() }
          : item
      );
      setPreloadedToolData('affirmations', nextItems);
      return nextItems;
    });

    try {
      const updated = await updateAffirmation(id, payload);
      setAffirmations((current) => {
        const nextItems = current.map((item) => (item.id === id ? updated : item));
        setPreloadedToolData('affirmations', nextItems);
        return nextItems;
      });
      return updated;
    } catch (error) {
      logger.debug('[Affirmations] Update failed:', error);
      setAffirmations(previous);
      setPreloadedToolData('affirmations', previous);
      setActionError('Affirmation konnte nicht aktualisiert werden.');
      throw error;
    }
  }, [affirmations]);

  const toggleRepeatedToday = useCallback(async (affirmation) => {
    if (blockIfOffline()) {
      setActionError(OFFLINE_WRITE_MESSAGE);
      return;
    }
    const today = getTodayIsoDate();
    const wasRepeatedToday = affirmation.last_repeated_date === today;
    const shouldRepeat = !wasRepeatedToday;
    const previous = affirmations;

    setAffirmations((current) => {
      const nextItems = current.map((item) =>
        item.id === affirmation.id
          ? {
              ...item,
              last_repeated_date: shouldRepeat ? today : null,
              total_repetitions: shouldRepeat
                ? Number(item.total_repetitions || 0) + 1
                : Number(item.total_repetitions || 0),
              updated_at: new Date().toISOString(),
            }
          : item
      );
      setPreloadedToolData('affirmations', nextItems);
      return nextItems;
    });

    try {
      const updated = await setAffirmationRepeated(
        affirmation.id,
        shouldRepeat,
        affirmation.total_repetitions
      );

      setAffirmations((current) => {
        const nextItems = current.map((item) => (item.id === affirmation.id ? updated : item));
        setPreloadedToolData('affirmations', nextItems);
        return nextItems;
      });
    } catch (error) {
      logger.debug('[Affirmations] Repeat failed:', error);
      setAffirmations(previous);
      setPreloadedToolData('affirmations', previous);
      setActionError('Status konnte nicht gespeichert werden.');
    }
  }, [affirmations]);

  const removeAffirmation = useCallback(async (id) => {
    if (blockIfOffline()) {
      setActionError(OFFLINE_WRITE_MESSAGE);
      return;
    }
    const previous = affirmations;

    setAffirmations((current) => {
      const nextItems = current.filter((item) => item.id !== id);
      setPreloadedToolData('affirmations', nextItems);
      return nextItems;
    });

    try {
      await deleteAffirmation(id);
    } catch (error) {
      logger.debug('[Affirmations] Delete failed:', error);
      setAffirmations(previous);
      setPreloadedToolData('affirmations', previous);
      setActionError('Affirmation konnte nicht gelöscht werden.');
    }
  }, [affirmations]);

  return {
    affirmations: sortAffirmations(affirmations),
    loading,
    loadError,
    actionError,
    setActionError,
    loadAffirmations,
    addAffirmation,
    editAffirmation,
    toggleRepeatedToday,
    removeAffirmation,
    reorder,
  };
}
