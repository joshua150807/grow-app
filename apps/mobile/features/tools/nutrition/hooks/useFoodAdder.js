import { useCallback, useState } from 'react';

import { createEntry } from '../services/nutritionApi';
import { runAction } from './useNutritionQuery';

/** Zustand für "Lebensmittel antippen → Menge wählen → eintragen". */
export function useFoodAdder(day, { onAdded } = {}) {
  const [food, setFood] = useState(null);
  const [lastAdded, setLastAdded] = useState(null);

  const submit = useCallback(async ({ amountG, meal }) => {
    if (!food) return null;
    const result = await runAction(
      () => createEntry({ kind: 'food', day, meal, food_id: food.id, amount_g: amountG }),
      'Der Eintrag konnte nicht gespeichert werden.',
    );
    if (!result.ok) return result.message;
    setLastAdded({ name: food.name, meal, kcal: result.result?.entry?.kcal ?? null });
    setFood(null);
    onAdded?.(result.result?.entry);
    return null;
  }, [day, food, onAdded]);

  return {
    food,
    open: setFood,
    close: () => setFood(null),
    submit,
    lastAdded,
    clearLastAdded: () => setLastAdded(null),
  };
}
