import { useCallback, useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { logger } from '../../../../lib/logger';
import { RECOMMENDATIONS } from '../data/recommendationsData';
import {
  COMPLETED_RECOMMENDATIONS_STORAGE_KEY,
  SAVED_RECOMMENDATIONS_STORAGE_KEY,
  VIEWED_RECOMMENDATIONS_STORAGE_KEY,
  addIdToList,
  toggleIdInList,
} from '../utils/recommendationUtils';

// Gemeinsamer, lokaler Store für Gemerkt / Erledigt / Angesehen.
// Übersicht und Kategorie-Liste lesen denselben Zustand und bleiben so synchron.

const STORAGE_KEYS = {
  saved: SAVED_RECOMMENDATIONS_STORAGE_KEY,
  completed: COMPLETED_RECOMMENDATIONS_STORAGE_KEY,
  viewed: VIEWED_RECOMMENDATIONS_STORAGE_KEY,
};

const VALID_IDS = new Set(RECOMMENDATIONS.map((item) => item.id));

let state = { saved: [], completed: [], viewed: [], loaded: false };
let loadPromise = null;
const listeners = new Set();
const writeQueues = {};

function normalizeIds(ids) {
  if (!Array.isArray(ids)) return [];
  return [...new Set(ids.filter((id) => VALID_IDS.has(id)))];
}

function setState(patch) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return state;
}

function parseStoredIds(raw) {
  if (!raw) return [];
  try {
    return normalizeIds(JSON.parse(raw));
  } catch {
    return [];
  }
}

function loadLibrary() {
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      const listNames = Object.keys(STORAGE_KEYS);
      const entries = await AsyncStorage.multiGet(listNames.map((name) => STORAGE_KEYS[name]));
      const patch = {};

      listNames.forEach((name, index) => {
        patch[name] = parseStoredIds(entries?.[index]?.[1]);
      });

      setState({ ...patch, loaded: true });
    } catch (error) {
      logger.warn('Could not load recommendation library', error);
      setState({ loaded: true });
    }
  })();

  return loadPromise;
}

function persistList(name, ids) {
  // Schreibvorgänge pro Liste nacheinander ausführen, damit der letzte Stand gewinnt.
  const previous = writeQueues[name] ?? Promise.resolve();

  writeQueues[name] = previous
    .catch(() => {})
    .then(() => AsyncStorage.setItem(STORAGE_KEYS[name], JSON.stringify(ids)))
    .catch((error) => {
      logger.warn(`Could not save recommendation list "${name}"`, error);
    });

  return writeQueues[name];
}

async function updateList(name, updater, id) {
  if (!VALID_IDS.has(id)) return;

  await loadLibrary();

  const nextIds = normalizeIds(updater(state[name], id));
  setState({ [name]: nextIds });
  await persistList(name, nextIds);
}

export function useRecommendationLibrary() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    loadLibrary();
  }, []);

  const toggleSaved = useCallback((id) => updateList('saved', toggleIdInList, id), []);
  const toggleCompleted = useCallback((id) => updateList('completed', toggleIdInList, id), []);
  const markViewed = useCallback((id) => {
    if (state.viewed.includes(id)) return Promise.resolve();
    return updateList('viewed', addIdToList, id);
  }, []);

  return {
    savedIds: snapshot.saved,
    completedIds: snapshot.completed,
    viewedIds: snapshot.viewed,
    loaded: snapshot.loaded,
    toggleSaved,
    toggleCompleted,
    markViewed,
  };
}
