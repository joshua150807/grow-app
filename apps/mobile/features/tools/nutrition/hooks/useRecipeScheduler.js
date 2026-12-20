import { useCallback, useState } from 'react';

import { createEntry, createPlanItem } from '../services/nutritionApi';
import { runAction } from './useNutritionQuery';

/**
 * Zustand für "Rezept ins Tagebuch / in den Planer". open(recipe, mode) öffnet das Sheet,
 * submit({ day, meal, servings }) speichert und liefert eine Fehlermeldung oder null.
 */
export function useRecipeScheduler({ onDone } = {}) {
  const [recipe, setRecipe] = useState(null);
  const [mode, setMode] = useState('diary');
  const [notice, setNotice] = useState(null);

  const open = useCallback((next, nextMode = 'diary') => {
    setMode(nextMode);
    setRecipe(next);
  }, []);

  const submit = useCallback(async ({ day, meal, servings }) => {
    if (!recipe) return null;
    const body = { kind: 'recipe', day, meal, recipe_id: recipe.id, servings };
    const result = mode === 'plan'
      ? await runAction(() => createPlanItem(body), 'Das Rezept konnte nicht eingeplant werden.')
      : await runAction(() => createEntry(body), 'Das Rezept konnte nicht eingetragen werden.');
    if (!result.ok) return result.message;
    setNotice(mode === 'plan' ? `${recipe.title} eingeplant.` : `${recipe.title} eingetragen.`);
    setRecipe(null);
    onDone?.({ mode, day, meal });
    return null;
  }, [mode, onDone, recipe]);

  return { recipe, mode, open, close: () => setRecipe(null), submit, notice, clearNotice: () => setNotice(null) };
}
