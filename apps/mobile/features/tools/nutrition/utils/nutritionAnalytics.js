import { bucketDays, fillDays, formatInt } from './nutritionFormat';

/** Farben der Makro-Segmente aus dem Design; Gold trennt die beiden Lila-Töne im Balken. */
export const MACRO_COLORS = {
  protein: '#9A3796',
  carbs: '#F2AE48',
  fat: '#DD8FC4',
};

export const ANALYTICS_RANGES = [
  { value: 'week', label: 'Woche' },
  { value: 'month', label: 'Monat' },
  { value: 'quarter', label: 'Quartal' },
  { value: 'year', label: 'Jahr' },
];

/** Balken fürs Diagramm: Tage, ab Quartal zu Wochen gemittelt; Makros als kcal-Anteile. */
export function chartBars(analytics) {
  if (!analytics) return [];
  const days = fillDays(analytics.from, analytics.to, analytics.days);
  const size = analytics.range === 'quarter' || analytics.range === 'year' ? 7 : 1;
  return bucketDays(days, size).map((bucket) => ({
    day: bucket.day,
    kcal: Math.round(bucket.kcal),
    protein: bucket.protein_g * 4,
    carbs: bucket.carbs_g * 4,
    fat: bucket.fat_g * 9,
    protein_g: bucket.protein_g,
    carbs_g: bucket.carbs_g,
    fat_g: bucket.fat_g,
    logged: bucket.entry_count > 0,
  }));
}

/** Veränderung gegenüber dem Vorzeitraum in Prozent (null ohne Vergleichsdaten). */
export function changePercent(current, previous) {
  const c = Number(current);
  const p = Number(previous);
  if (!Number.isFinite(c) || !Number.isFinite(p) || p <= 0) return null;
  return Math.round(((c - p) / p) * 100);
}

/**
 * Empfehlung aus echten Daten (Regeln, keine KI): wichtigster Punkt zuerst.
 * Liefert { title, text } oder null, wenn zu wenig erfasst ist.
 */
export function analyticsInsight(analytics) {
  const average = analytics?.average;
  const goals = analytics?.goals;
  if (!average || average.logged_days < 3) {
    return { title: 'Mehr Daten sammeln', text: 'Trag an mindestens 3 Tagen ein, was du isst – dann zeigt Grow dir hier eine Empfehlung.' };
  }
  if (!goals) {
    return { title: 'Ziel festlegen', text: 'Lege ein Ernährungsziel fest, damit Grow deine Werte einordnen kann.' };
  }
  const proteinShare = goals.protein_g > 0 ? average.protein_g / goals.protein_g : 1;
  const kcalShare = goals.kcal > 0 ? average.kcal / goals.kcal : 1;
  if (proteinShare < 0.85) {
    return {
      title: 'Mehr Protein',
      text: `Im Schnitt ${formatInt(average.protein_g)} g statt ${formatInt(goals.protein_g)} g. Eine proteinreiche Zwischenmahlzeit (z. B. Skyr) schließt die Lücke.`,
    };
  }
  if (kcalShare > 1.1) {
    return {
      title: 'Etwas über dem Ziel',
      text: `Du liegst im Schnitt ${formatInt(average.kcal - goals.kcal)} kcal über deinem Ziel. Prüfe Snacks und Getränke.`,
    };
  }
  if (kcalShare < 0.85) {
    return {
      title: 'Etwas unter dem Ziel',
      text: `Du liegst im Schnitt ${formatInt(goals.kcal - average.kcal)} kcal unter deinem Ziel. Achte auf regelmäßige Mahlzeiten.`,
    };
  }
  if (average.fiber_g < 25) {
    return { title: 'Ballaststoffe im Blick', text: `Im Schnitt ${formatInt(average.fiber_g)} g Ballaststoffe – mehr Gemüse, Hülsenfrüchte oder Vollkorn helfen.` };
  }
  return { title: 'Weiter so', text: 'Kalorien und Protein liegen im Zielbereich. Bleib dran!' };
}
