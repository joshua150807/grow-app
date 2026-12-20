import { parseNumber } from './nutritionFormat';

/** Grenzen wie im Backend (goalsInputSchema), damit Fehler schon vor dem Request sichtbar sind. */
export const GOAL_LIMITS = {
  kcal: { min: 800, max: 8000, label: 'Kalorien' },
  protein_g: { min: 0, max: 600, label: 'Protein' },
  carbs_g: { min: 0, max: 1200, label: 'Kohlenhydrate' },
  fat_g: { min: 0, max: 400, label: 'Fett' },
  fiber_g: { min: 0, max: 150, label: 'Ballaststoffe' },
  water_ml: { min: 0, max: 10000, label: 'Wasser' },
};

/** Formularwerte (Text) → ganze Zahlen; liefert { ok, goals } oder { ok: false, message }. */
export function validateGoalsForm(form) {
  const goals = {};
  for (const [key, limit] of Object.entries(GOAL_LIMITS)) {
    const value = parseNumber(form?.[key]);
    if (value === null) return { ok: false, message: `Bitte gib einen Wert für ${limit.label} ein.` };
    const rounded = Math.round(value);
    if (rounded < limit.min || rounded > limit.max) {
      return { ok: false, message: `${limit.label} muss zwischen ${limit.min} und ${limit.max} liegen.` };
    }
    goals[key] = rounded;
  }
  return { ok: true, goals };
}
