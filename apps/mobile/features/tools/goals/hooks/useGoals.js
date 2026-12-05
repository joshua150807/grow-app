import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  getGoals,
  addGoal,
  toggleGoal,
  deleteGoal,
  updateGoal,
} from '../services/goals';
import { getPreloadedToolData, setPreloadedToolData } from '../../../../lib/preloadedTools';
import {
  blockIfOffline,
  createOfflineError,
  offlineAwareLoadMessage,
  offlineAwareMessage,
  OFFLINE_WRITE_MESSAGE,
  shouldKeepCachedDataOnError,
} from '../../../../lib/offline/offlineGuard';
import { reorderGoals } from '../../services/toolOrder';
import { useSerialReorder } from '../../hooks/useSerialReorder';
import { applyOpenDrag, sortOpenThenCompleted } from '../../utils/manualOrder';
import { getCurrentUserId } from '../../../../services/authUser';

const CATEGORY_CODES = ['monthly', 'yearly', 'lifetime'];

export function useGoals(selectedCategory) {
  const cacheKey = `goals:${selectedCategory}`;
  const preloadedGoals = getPreloadedToolData(cacheKey);
  const [goals, setGoals] = useState(() => sortOpenThenCompleted(preloadedGoals ?? []));
  const [loading, setLoading] = useState(!preloadedGoals);
  const [loadError, setLoadError] = useState(null);
  const [actionError, setActionError] = useState(null);

  const loadGoals = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
    }
    setLoadError(null);

    try {
      const data = await getGoals(selectedCategory);
      const sorted = sortOpenThenCompleted(data);
      setGoals(sorted);
      setPreloadedToolData(cacheKey, sorted);
    } catch (e) {
      // Offline mit gespeichertem Stand: Ziele stehen lassen.
      if (!shouldKeepCachedDataOnError(e, getPreloadedToolData(cacheKey) != null)) {
        setLoadError(offlineAwareLoadMessage(e, 'Ziele konnten nicht geladen werden.'));
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [selectedCategory, cacheKey]);

  useEffect(() => {
    const cached = getPreloadedToolData(cacheKey);

    if (cached) {
      setGoals(cached);
      setLoading(false);
      loadGoals({ silent: true });
      return;
    }

    loadGoals();
  }, [cacheKey, loadGoals]);

  const completedCount = useMemo(
    () => goals.filter(goal => goal.completed).length,
    [goals]
  );

  const total = goals.length;
  const progress = total === 0 ? 0 : completedCount / total;

  const reloadReorderScope = useCallback(async (ownerId, payload) => {
    const categoryIndex = CATEGORY_CODES.indexOf(payload.category);
    if (categoryIndex < 0) return;
    const sorted = sortOpenThenCompleted(await getGoals(categoryIndex));
    if (await getCurrentUserId() !== ownerId) return;
    const scopeCacheKey = `goals:${categoryIndex}`;
    setPreloadedToolData(scopeCacheKey, sorted);
    if (categoryIndex === selectedCategory) setGoals(sorted);
  }, [selectedCategory]);

  const enqueueReorder = useSerialReorder({
    persist: (payload, ownerId) => reorderGoals(
      payload.category, payload.orderedIds, { expectedUserId: ownerId }
    ),
    reload: reloadReorderScope,
    onError: () => setActionError('Reihenfolge konnte nicht gespeichert werden.'),
  });

  const reorder = useCallback((reorderedOpen) => {
    setGoals(prev => {
      const nextGoals = applyOpenDrag(prev, reorderedOpen).map((goal, index) => ({
        ...goal,
        sort_position: goal.completed ? goal.sort_position : index,
      }));
      setPreloadedToolData(cacheKey, nextGoals);
      return nextGoals;
    });
    const category = CATEGORY_CODES[selectedCategory];
    void enqueueReorder(`goals:${category}`, {
      category,
      orderedIds: reorderedOpen.map(goal => goal.id),
    });
  }, [cacheKey, enqueueReorder, selectedCategory]);

  const toggle = useCallback(async (id, currentCompleted) => {
    if (blockIfOffline()) {
      setActionError(OFFLINE_WRITE_MESSAGE);
      return;
    }
    const nextCompleted = !currentCompleted;

    setGoals(prev => {
      const nextGoals = sortOpenThenCompleted(prev.map(goal =>
        goal.id === id ? { ...goal, completed: nextCompleted } : goal
      ));
      setPreloadedToolData(cacheKey, nextGoals);
      return nextGoals;
    });

    try {
      await toggleGoal(id, nextCompleted);
    } catch (e) {
      setActionError('Änderung konnte nicht gespeichert werden.');

      setGoals(prev => {
        const nextGoals = sortOpenThenCompleted(prev.map(goal =>
          goal.id === id ? { ...goal, completed: currentCompleted } : goal
        ));
        setPreloadedToolData(cacheKey, nextGoals);
        return nextGoals;
      });
    }
  }, [cacheKey]);

  const remove = useCallback(async (id) => {
    if (blockIfOffline()) {
      setActionError(OFFLINE_WRITE_MESSAGE);
      return;
    }
    setGoals(prev => {
      const nextGoals = prev.filter(goal => goal.id !== id);
      setPreloadedToolData(cacheKey, nextGoals);
      return nextGoals;
    });

    try {
      await deleteGoal(id);
    } catch (e) {
      setActionError('Ziel konnte nicht gelöscht werden.');
      loadGoals();
    }
  }, [loadGoals, cacheKey]);

  const add = useCallback(async (name, category, deadline) => {
    const newGoal = await addGoal(name, category, deadline);
    if (category !== selectedCategory) {
      return;
    }

    setGoals(prev => {
      const nextGoals = sortOpenThenCompleted([...prev, newGoal]);
      setPreloadedToolData(cacheKey, nextGoals);
      return nextGoals;
    });
  }, [cacheKey, selectedCategory]);

  const update = useCallback(async (id, name, deadline) => {
    const cleanName = name.trim();
    const cleanDeadline = deadline?.trim() || null;

    if (blockIfOffline()) {
      setActionError(OFFLINE_WRITE_MESSAGE);
      throw createOfflineError();
    }

    const previousGoals = goals;

    setGoals(prev => {
      const nextGoals = prev.map(goal =>
        goal.id === id
          ? { ...goal, name: cleanName, deadline: cleanDeadline }
          : goal
      );
      setPreloadedToolData(cacheKey, nextGoals);
      return nextGoals;
    });

    try {
      const updatedGoal = await updateGoal(id, cleanName, cleanDeadline);

      setGoals(prev => {
        const nextGoals = prev.map(goal =>
          goal.id === id ? updatedGoal : goal
        );
        setPreloadedToolData(cacheKey, nextGoals);
        return nextGoals;
      });
    } catch (e) {
      setActionError(offlineAwareMessage(e, 'Ziel konnte nicht aktualisiert werden.'));
      setGoals(previousGoals);
      setPreloadedToolData(cacheKey, previousGoals);
      throw e;
    }
  }, [goals, cacheKey]);

  return {
    goals,
    loading,
    loadError,
    actionError,
    setActionError,
    completedCount,
    total,
    progress,
    loadGoals,
    toggle,
    remove,
    add,
    update,
    reorder,
  };
}
