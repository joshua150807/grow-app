/**
 * Formatierung und Datumshilfen für das Ernährungs-Tool. Reine Funktionen (getestet in
 * nutritionTool.test.cjs).
 */

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];

export const MEAL_LABELS = {
  breakfast: 'Frühstück',
  lunch: 'Mittagessen',
  dinner: 'Abendessen',
  snack: 'Snacks',
};

/** Ionicons pro Mahlzeit (wie im Design: Sonnenaufgang, Sonne, Mond, Apfel). */
export const MEAL_ICONS = {
  breakfast: 'partly-sunny-outline',
  lunch: 'sunny-outline',
  dinner: 'moon-outline',
  snack: 'nutrition-outline',
};

const WEEKDAYS_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WEEKDAYS_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const MONTHS_SHORT = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];

/** Lokaler Kalendertag als YYYY-MM-DD. */
export function toDayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDayKey(day) {
  const [y, m, d] = String(day).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12);
}

export function isDayKey(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && toDayKey(parseDayKey(value)) === value;
}

export function shiftDay(day, delta) {
  const date = parseDayKey(day);
  date.setDate(date.getDate() + delta);
  return toDayKey(date);
}

/** Montag der Woche, in der der Tag liegt. */
export function weekStart(day) {
  const date = parseDayKey(day);
  const offset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - offset);
  return toDayKey(date);
}

export function weekdayShort(day) {
  return WEEKDAYS_SHORT[parseDayKey(day).getDay()];
}

export function shortDate(day) {
  const date = parseDayKey(day);
  return `${String(date.getDate()).padStart(2, '0')}.${String(date.getMonth() + 1).padStart(2, '0')}.`;
}

export function monthDay(day) {
  const date = parseDayKey(day);
  return `${date.getDate()}. ${MONTHS_SHORT[date.getMonth()]}`;
}

/** "Heute, 19. Dezember" / "Gestern, …" / "Dienstag, 16. Dezember". */
export function dayTitle(day, today = toDayKey()) {
  const date = parseDayKey(day);
  const rest = `${date.getDate()}. ${MONTHS[date.getMonth()]}`;
  if (day === today) return `Heute, ${rest}`;
  if (day === shiftDay(today, -1)) return `Gestern, ${rest}`;
  if (day === shiftDay(today, 1)) return `Morgen, ${rest}`;
  return `${WEEKDAYS_LONG[date.getDay()]}, ${rest}`;
}

export function longDayTitle(day) {
  const date = parseDayKey(day);
  return `${WEEKDAYS_LONG[date.getDay()]}, ${date.getDate()}. ${MONTHS[date.getMonth()]}`;
}

export function weekRangeTitle(start) {
  const end = shiftDay(start, 6);
  const a = parseDayKey(start);
  const b = parseDayKey(end);
  if (a.getMonth() === b.getMonth()) return `Woche ${a.getDate()}. – ${b.getDate()}. ${MONTHS[b.getMonth()]}`;
  return `Woche ${a.getDate()}. ${MONTHS_SHORT[a.getMonth()]} – ${b.getDate()}. ${MONTHS_SHORT[b.getMonth()]}`;
}

/** Ganze Zahl mit Tausenderpunkt: 1850 → "1.850". */
export function formatInt(value) {
  const number = Math.round(Number(value) || 0);
  const sign = number < 0 ? '−' : '';
  return sign + String(Math.abs(number)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Eine Nachkommastelle, deutsches Komma, ",0" weglassen wenn gewünscht. */
export function formatDecimal(value, { keepZero = true } = {}) {
  const number = Math.round((Number(value) || 0) * 10) / 10;
  const text = Math.abs(number).toFixed(1).replace('.', ',');
  const trimmed = keepZero ? text : text.replace(/,0$/, '');
  return (number < 0 ? '−' : '') + trimmed;
}

export function formatGrams(value) {
  const number = Number(value) || 0;
  return `${number >= 100 ? formatInt(number) : formatDecimal(number, { keepZero: false })} g`;
}

export function formatKcal(value) {
  return `${formatInt(value)} kcal`;
}

/** Liter mit einer Nachkommastelle: 2000 → "2,0". */
export function formatLiters(ml) {
  return formatDecimal((Number(ml) || 0) / 1000);
}

export function formatSignedKg(value) {
  if (value === null || value === undefined) return null;
  const number = Math.round(Number(value) * 10) / 10;
  if (number === 0) return '±0,0 kg';
  return `${number > 0 ? '+' : '−'}${Math.abs(number).toFixed(1).replace('.', ',')} kg`;
}

/** Anteil 0..1 für Fortschrittsbalken (über 100 % wird gekappt). */
export function progress(value, goal) {
  const v = Number(value) || 0;
  const g = Number(goal) || 0;
  if (g <= 0) return 0;
  return Math.max(0, Math.min(1, v / g));
}

export function percent(value, goal) {
  const g = Number(goal) || 0;
  if (g <= 0) return 0;
  return Math.round(((Number(value) || 0) / g) * 100);
}

/** Startwerte, solange der Nutzer noch keine Ziele gesetzt hat. */
export const DEFAULT_GOALS = {
  kcal: 2500,
  protein_g: 150,
  carbs_g: 280,
  fat_g: 80,
  fiber_g: 30,
  water_ml: 3000,
  goal_type: 'maintain',
  adjust_mode: 'suggestion',
};

/**
 * Makros aus Kalorien und Protein ableiten (25 % Fett, Rest Kohlenhydrate) – für den
 * "Aus Kalorien berechnen"-Knopf auf dem Ziele-Screen.
 */
export function macrosFromKcal(kcal, proteinG) {
  const k = Math.max(0, Math.round(Number(kcal) || 0));
  const protein = Math.max(0, Math.round(Number(proteinG) || 0));
  const fat = Math.round((k * 0.25) / 9);
  const carbs = Math.max(0, Math.round((k - protein * 4 - fat * 9) / 4));
  return { protein_g: protein, carbs_g: carbs, fat_g: fat };
}

/** Nährwerte eines Lebensmittels (pro 100 g) für eine Menge. */
export function nutrientsFor(food, amountG) {
  const factor = (Number(amountG) || 0) / 100;
  const round = (value) => Math.round((Number(value) || 0) * factor * 10) / 10;
  return {
    kcal: round(food?.kcal_100g),
    protein_g: round(food?.protein_100g),
    carbs_g: round(food?.carbs_100g),
    fat_g: round(food?.fat_100g),
  };
}

/** Eingabe "12,5" oder "12.5" → Zahl; leer/ungültig → null. */
export function parseNumber(text) {
  if (text === null || text === undefined) return null;
  const cleaned = String(text).trim().replace(/\s/g, '').replace(',', '.');
  if (cleaned === '') return null;
  const number = Number(cleaned);
  return Number.isFinite(number) ? number : null;
}

/** Wochen-/Monats-Buckets für das Jahres-Diagramm: Tage zu Wochen mitteln. */
export function bucketDays(days, size) {
  if (size <= 1) return days;
  const buckets = [];
  for (let i = 0; i < days.length; i += size) {
    const slice = days.slice(i, i + size);
    const logged = slice.filter((day) => day.entry_count > 0);
    const avg = (key) => (logged.length ? logged.reduce((sum, day) => sum + (Number(day[key]) || 0), 0) / logged.length : 0);
    buckets.push({
      day: slice[0].day,
      kcal: avg('kcal'),
      protein_g: avg('protein_g'),
      carbs_g: avg('carbs_g'),
      fat_g: avg('fat_g'),
      entry_count: logged.length,
    });
  }
  return buckets;
}

/** Alle Tage eines Zeitraums, fehlende mit 0 aufgefüllt (für Diagramme und die Tagesleiste). */
export function fillDays(from, to, days) {
  const byDay = new Map((days || []).map((day) => [day.day, day]));
  const result = [];
  for (let day = from; day <= to; day = shiftDay(day, 1)) {
    result.push(byDay.get(day) ?? { day, kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0, entry_count: 0 });
  }
  return result;
}
