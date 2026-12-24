import { EQUIPMENT_GROUPS, GOALS, MUSCLE_GROUPS } from './exerciseLibraryLabels';

// Filters travel as route params (strings); these helpers keep only known values.

const keys = (list) => new Set(list.map((item) => item.key));
const MUSCLE_KEYS = keys(MUSCLE_GROUPS);
const EQUIPMENT_KEYS = keys(EQUIPMENT_GROUPS);
const GOAL_KEYS = keys(GOALS);

const first = (value) => (Array.isArray(value) ? value[0] : value);

export function filterFromParams(params = {}) {
  const muscleGroup = first(params.muscleGroup);
  const equipmentGroup = first(params.equipmentGroup);
  const goal = first(params.goal);
  const search = first(params.search);
  return {
    muscleGroup: MUSCLE_KEYS.has(muscleGroup) ? muscleGroup : null,
    equipmentGroup: EQUIPMENT_KEYS.has(equipmentGroup) ? equipmentGroup : null,
    goal: GOAL_KEYS.has(goal) ? goal : null,
    favorites: first(params.favorites) === '1',
    search: typeof search === 'string' ? search.slice(0, 60) : '',
  };
}

export function filterToParams(filter = {}) {
  const params = {};
  if (MUSCLE_KEYS.has(filter.muscleGroup)) params.muscleGroup = filter.muscleGroup;
  if (EQUIPMENT_KEYS.has(filter.equipmentGroup)) params.equipmentGroup = filter.equipmentGroup;
  if (GOAL_KEYS.has(filter.goal)) params.goal = filter.goal;
  if (filter.favorites) params.favorites = '1';
  const search = typeof filter.search === 'string' ? filter.search.trim().slice(0, 60) : '';
  if (search) params.search = search;
  return params;
}

export function activeFilterCount(filter = {}) {
  return [filter.muscleGroup, filter.equipmentGroup, filter.goal, filter.favorites].filter(Boolean).length;
}
