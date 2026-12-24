import { router } from 'expo-router';

import { filterToParams } from './exerciseLibraryFilter';

export function openLibraryList(filter) {
  router.push({ pathname: '/tools/training-v2-library-list', params: filterToParams(filter) });
}

export function openLibraryExercise(card) {
  if (!card?.id) return;
  router.push({ pathname: '/tools/training-v2-library-exercise', params: { id: card.id } });
}
