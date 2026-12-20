import type { FoodRecord, GoalsRecord, TrainingActivity } from './nutritionRepository.js';
import type { GoalType } from './nutritionSchemas.js';

/**
 * Reine Rechenfunktionen des Ernährungs-Tools (ohne DB), damit sie direkt testbar sind.
 * Alle Schätzungen sind Richtwerte und werden in der App so gekennzeichnet.
 */

export type Nutrients = {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
};

const round1 = (value: number) => Math.round(value * 10) / 10;

export function nutrientsForAmount(food: Pick<FoodRecord, 'kcal_100g' | 'protein_100g' | 'carbs_100g' | 'fat_100g' | 'fiber_100g'>, amountG: number): Nutrients {
  const factor = amountG / 100;
  return {
    kcal: round1(food.kcal_100g * factor),
    protein_g: round1(food.protein_100g * factor),
    carbs_g: round1(food.carbs_100g * factor),
    fat_g: round1(food.fat_100g * factor),
    fiber_g: round1((food.fiber_100g ?? 0) * factor),
  };
}

export function scaleNutrients(nutrients: Nutrients, factor: number): Nutrients {
  return {
    kcal: round1(nutrients.kcal * factor),
    protein_g: round1(nutrients.protein_g * factor),
    carbs_g: round1(nutrients.carbs_g * factor),
    fat_g: round1(nutrients.fat_g * factor),
    fiber_g: round1(nutrients.fiber_g * factor),
  };
}

export function sumNutrients(items: Nutrients[]): Nutrients {
  const total = items.reduce<Nutrients>((sum, item) => ({
    kcal: sum.kcal + item.kcal,
    protein_g: sum.protein_g + item.protein_g,
    carbs_g: sum.carbs_g + item.carbs_g,
    fat_g: sum.fat_g + item.fat_g,
    fiber_g: sum.fiber_g + item.fiber_g,
  }), { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 });
  return {
    kcal: Math.round(total.kcal),
    protein_g: round1(total.protein_g),
    carbs_g: round1(total.carbs_g),
    fat_g: round1(total.fat_g),
    fiber_g: round1(total.fiber_g),
  };
}

export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export type WeightPoint = { day: string; weight_kg: number };

/** Steigung der Gewichtskurve in kg pro Woche (kleinste Quadrate). null bei zu wenig Daten. */
export function weeklyWeightTrend(points: WeightPoint[], { minPoints = 3, minSpanDays = 10 } = {}): number | null {
  if (points.length < minPoints) return null;
  const sorted = [...points].sort((a, b) => a.day.localeCompare(b.day));
  const first = sorted[0].day;
  const span = daysBetween(first, sorted[sorted.length - 1].day);
  if (span < minSpanDays) return null;
  const xs = sorted.map((point) => daysBetween(first, point.day));
  const ys = sorted.map((point) => point.weight_kg);
  const meanX = xs.reduce((a, b) => a + b, 0) / xs.length;
  const meanY = ys.reduce((a, b) => a + b, 0) / ys.length;
  let numerator = 0;
  let denominator = 0;
  for (let i = 0; i < xs.length; i += 1) {
    numerator += (xs[i] - meanX) * (ys[i] - meanY);
    denominator += (xs[i] - meanX) ** 2;
  }
  if (denominator === 0) return null;
  return Math.round((numerator / denominator) * 7 * 100) / 100;
}

/** Gewichtsänderung zwischen erstem und letztem Wert eines Zeitraums (kg, 1 Nachkommastelle). */
export function weightChange(points: WeightPoint[]): number | null {
  if (points.length < 2) return null;
  const sorted = [...points].sort((a, b) => a.day.localeCompare(b.day));
  return round1(sorted[sorted.length - 1].weight_kg - sorted[0].weight_kg);
}

export const DEFAULT_BODY_WEIGHT_KG = 75;

const MET_BY_UNIT: Record<string, number> = {
  strength: 5,
  run: 9,
  mobility: 2.5,
  stretching: 2.3,
};

/** Grober Mehrbedarf durch Training (kcal, auf 10 gerundet). */
export function estimateTrainingKcal(activities: TrainingActivity[], weightKg: number | null): number {
  const weight = weightKg ?? DEFAULT_BODY_WEIGHT_KG;
  let total = 0;
  for (const activity of activities) {
    if (activity.kind === 'run' && activity.distance_meters && activity.distance_meters > 0) {
      // Laufen: ~1 kcal pro kg Körpergewicht und km.
      total += (activity.distance_meters / 1000) * weight;
    } else {
      const met = MET_BY_UNIT[activity.unit_type] ?? 4;
      // Nettobedarf (MET − 1), weil der Grundumsatz schon im Kalorienziel steckt.
      total += (met - 1) * weight * (activity.duration_seconds / 3600);
    }
  }
  return Math.round(total / 10) * 10;
}

export const TARGET_WEEKLY_CHANGE: Record<GoalType, number> = {
  gain: 0.25,
  maintain: 0,
  lose: -0.5,
};

const KCAL_PER_KG = 7700;
const MAX_ADJUSTMENT_KCAL = 300;
const TREND_TOLERANCE_KG = 0.1;

export type AdjustmentReason = {
  key: 'weight' | 'training' | 'goal';
  label: string;
  detail: string;
  applies: boolean;
};

export type AdjustmentSuggestion =
  | { status: 'no_goals' }
  | { status: 'not_enough_data'; weigh_ins: number; needed_days: number }
  | {
    status: 'ok';
    current_kcal: number;
    suggested_kcal: number;
    delta_kcal: number;
    weekly_trend_kg: number;
    macros: { protein_g: number; carbs_g: number; fat_g: number };
    reasons: AdjustmentReason[];
  };

const GOAL_LABEL: Record<GoalType, string> = {
  gain: 'Muskelaufbau',
  maintain: 'Gewicht halten',
  lose: 'Abnehmen',
};

function formatKg(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '±';
  const digits = Math.abs(value * 10) % 1 === 0 ? 1 : 2;
  return `${sign}${Math.abs(value).toFixed(digits).replace('.', ',')} kg / Woche`;
}

function roundTo50(value: number): number {
  return Math.round(value / 50) * 50;
}

export function macrosForKcal(kcal: number, proteinG: number): { protein_g: number; carbs_g: number; fat_g: number } {
  const protein = Math.min(proteinG, Math.round((kcal * 0.4) / 4));
  const fat = Math.round((kcal * 0.25) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { protein_g: protein, carbs_g: carbs, fat_g: fat };
}

/**
 * Vorschlag für ein neues Kalorienziel. Basis ist der Gewichtstrend der letzten 4 Wochen im
 * Vergleich zur Zielrichtung, dazu eine kleine Korrektur bei deutlich mehr/weniger Training.
 * Höchstens ±300 kcal pro Anpassung, nie unter 1.200 kcal.
 */
export function suggestAdjustment({
  goals,
  weights,
  recentTrainings,
  previousTrainings,
}: {
  goals: GoalsRecord | null;
  weights: WeightPoint[];
  recentTrainings: number;
  previousTrainings: number;
}): AdjustmentSuggestion {
  if (!goals) return { status: 'no_goals' };
  const trend = weeklyWeightTrend(weights);
  if (trend === null) {
    const sorted = [...weights].sort((a, b) => a.day.localeCompare(b.day));
    const span = sorted.length > 0 ? daysBetween(sorted[0].day, sorted[sorted.length - 1].day) : 0;
    return { status: 'not_enough_data', weigh_ins: weights.length, needed_days: Math.max(0, 10 - span) };
  }

  const target = TARGET_WEEKLY_CHANGE[goals.goal_type];
  const deviation = trend - target;
  let delta = Math.abs(deviation) <= TREND_TOLERANCE_KG ? 0 : (-deviation * KCAL_PER_KG) / 7;

  const trainingChange = recentTrainings - previousTrainings;
  if (trainingChange >= 2) delta += 50;
  if (trainingChange <= -2) delta -= 50;

  delta = roundTo50(Math.max(-MAX_ADJUSTMENT_KCAL, Math.min(MAX_ADJUSTMENT_KCAL, delta)));
  const suggested = Math.max(1200, Math.min(8000, goals.kcal + delta));
  const finalDelta = suggested - goals.kcal;

  return {
    status: 'ok',
    current_kcal: goals.kcal,
    suggested_kcal: suggested,
    delta_kcal: finalDelta,
    weekly_trend_kg: trend,
    macros: finalDelta === 0
      ? { protein_g: goals.protein_g, carbs_g: goals.carbs_g, fat_g: goals.fat_g }
      : macrosForKcal(suggested, goals.protein_g),
    reasons: [
      {
        key: 'weight',
        label: 'Gewichtsentwicklung',
        detail: formatKg(trend),
        applies: Math.abs(deviation) > TREND_TOLERANCE_KG,
      },
      {
        key: 'training',
        label: 'Trainingsumfang',
        detail: `${trainingChange >= 0 ? '+' : '−'}${Math.abs(trainingChange)} Einheiten (letzte 14 Tage)`,
        applies: Math.abs(trainingChange) >= 2,
      },
      {
        key: 'goal',
        label: 'Zielrichtung',
        detail: `${GOAL_LABEL[goals.goal_type]} (${formatKg(target)})`,
        applies: true,
      },
    ],
  };
}
