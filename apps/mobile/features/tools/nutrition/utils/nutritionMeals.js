import { MEALS } from './nutritionFormat';

/** Passende Mahlzeit zur Uhrzeit; für andere Tage als heute immer Frühstück zuerst. */
export function defaultMealForNow(isToday = true, date = new Date()) {
  if (!isToday) return 'breakfast';
  const minutes = date.getHours() * 60 + date.getMinutes();
  if (minutes < 10 * 60 + 30) return 'breakfast';
  if (minutes < 15 * 60) return 'lunch';
  if (minutes < 17 * 60 + 30) return 'snack';
  if (minutes < 22 * 60) return 'dinner';
  return 'snack';
}

export function isMeal(value) {
  return MEALS.includes(value);
}
