// Stichtag für den „Brief an mich“: immer um 9:00 Uhr Ortszeit am gewählten Tag.

export const LETTER_DELIVERY_HOUR = 9;
export const LETTER_MAX_YEARS = 5;

export const LETTER_DELIVERY_OPTIONS = [
  { key: '3m', label: 'In 3 Monaten', months: 3 },
  { key: '6m', label: 'In 6 Monaten', months: 6 },
  { key: '1y', label: 'In 1 Jahr', months: 12 },
  { key: 'custom', label: 'Eigenes Datum', months: null },
];

function atDeliveryHour(year, monthIndex, day) {
  // Tag auf das Monatsende begrenzen (31. + 3 Monate darf nicht in den Folgemonat rutschen).
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  return new Date(year, monthIndex, Math.min(day, lastDay), LETTER_DELIVERY_HOUR, 0, 0, 0);
}

export function addMonthsAtDeliveryHour(from, months) {
  return atDeliveryHour(from.getFullYear(), from.getMonth() + months, from.getDate());
}

export function getEarliestCustomDate(now = new Date()) {
  // Kein Begrenzen aufs Monatsende: der 31. + 1 Tag ist der 1. des Folgemonats.
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, LETTER_DELIVERY_HOUR, 0, 0, 0);
}

export function getLatestCustomDate(now = new Date()) {
  return atDeliveryHour(now.getFullYear() + LETTER_MAX_YEARS, now.getMonth(), now.getDate());
}

// Liefert den Stichtag oder null, wenn das eigene Datum außerhalb von morgen bis in 5 Jahren liegt.
export function getDeliveryDate(optionKey, customDate, now = new Date()) {
  const option = LETTER_DELIVERY_OPTIONS.find(entry => entry.key === optionKey);
  if (!option) return null;

  if (option.months !== null) return addMonthsAtDeliveryHour(now, option.months);

  if (!(customDate instanceof Date) || Number.isNaN(customDate.getTime())) return null;
  const date = atDeliveryHour(customDate.getFullYear(), customDate.getMonth(), customDate.getDate());
  if (date < getEarliestCustomDate(now) || date > getLatestCustomDate(now)) return null;
  return date;
}

const DATE_FORMAT = { day: 'numeric', month: 'long', year: 'numeric' };

export function formatLetterDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('de-DE', DATE_FORMAT);
}
