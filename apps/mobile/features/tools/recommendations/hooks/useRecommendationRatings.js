import { useCallback, useEffect, useSyncExternalStore } from 'react';

import { logger } from '../../../../lib/logger';
import { requestGrowPointsCheck } from '../../../gamification/services/growPointsEvents';
import {
  deleteRecommendationRating,
  isRecommendationRatingsEnabled,
  listRecommendationRatings,
  setRecommendationRating,
} from '../services/recommendationRatings';

// Gemeinsamer Store für Nutzerbewertungen (Aggregat + eigene Bewertung), geteilt zwischen allen Screens.

let state = { byId: {}, loaded: false, error: false };
let loadPromise = null;
let mutationCounter = 0;
const latestMutationById = {};
const listeners = new Set();

function setState(patch) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function setSummary(summary) {
  setState({ byId: { ...state.byId, [summary.recommendationId]: summary } });
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return state;
}

function loadRatings({ force = false } = {}) {
  if (!isRecommendationRatingsEnabled()) return Promise.resolve();
  if (loadPromise && !force) return loadPromise;

  loadPromise = (async () => {
    try {
      const items = await listRecommendationRatings();
      const byId = {};
      items.forEach((item) => {
        byId[item.recommendationId] = item;
      });
      setState({ byId, loaded: true, error: false });
    } catch (error) {
      logger.warn('Could not load recommendation ratings', error);
      setState({ loaded: true, error: true });
      loadPromise = null;
    }
  })();

  return loadPromise;
}

export function emptyRatingSummary(recommendationId) {
  return { recommendationId, average: 0, count: 0, myRating: null };
}

// Lokale Vorschau, bis die Antwort vom Server da ist.
export function applyOptimisticRating(summary, nextRating) {
  const total = summary.average * summary.count;
  const hadRating = Number.isInteger(summary.myRating);
  let count = summary.count;
  let sum = total;

  if (hadRating) {
    sum -= summary.myRating;
    count -= 1;
  }

  if (Number.isInteger(nextRating)) {
    sum += nextRating;
    count += 1;
  }

  return {
    ...summary,
    average: count > 0 ? Math.round((sum / count) * 100) / 100 : 0,
    count: Math.max(0, count),
    myRating: Number.isInteger(nextRating) ? nextRating : null,
  };
}

async function rate(recommendationId, nextRating) {
  const previous = state.byId[recommendationId] ?? emptyRatingSummary(recommendationId);
  const mutationId = ++mutationCounter;
  latestMutationById[recommendationId] = mutationId;

  setSummary(applyOptimisticRating(previous, nextRating));

  try {
    const summary = Number.isInteger(nextRating)
      ? await setRecommendationRating(recommendationId, nextRating)
      : await deleteRecommendationRating(recommendationId);

    if (latestMutationById[recommendationId] === mutationId) {
      setSummary(summary);
    }
    if (Number.isInteger(nextRating)) {
      requestGrowPointsCheck({ refType: 'recommendation', refId: recommendationId, label: 'Bewertung' });
    }
    return true;
  } catch (error) {
    logger.warn('Could not save recommendation rating', error);
    if (latestMutationById[recommendationId] === mutationId) {
      setSummary(previous);
    }
    return false;
  }
}

export function useRecommendationRatings() {
  const enabled = isRecommendationRatingsEnabled();
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    if (enabled) loadRatings();
  }, [enabled]);

  const setRating = useCallback(
    (recommendationId, rating) => (enabled ? rate(recommendationId, rating) : Promise.resolve(false)),
    [enabled]
  );

  const reload = useCallback(() => loadRatings({ force: true }), []);

  return {
    enabled,
    ratingsById: snapshot.byId,
    loaded: snapshot.loaded,
    error: snapshot.error,
    setRating,
    reload,
  };
}
