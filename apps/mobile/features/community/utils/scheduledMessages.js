// "Nachricht planen": presets and labels. The backend accepts send times between one minute
// and one year from now (see scheduledMessageService.ts).
export const SCHEDULE_MIN_LEAD_MS = 60_000;
export const SCHEDULE_MAX_LEAD_MS = 365 * 24 * 60 * 60_000;

function atTime(base, dayOffset, hours, minutes = 0) {
  const date = new Date(base.getTime());
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hours, minutes, 0, 0);
  return date;
}

/** Quick choices shown in the sheet; only those still in the future are offered. */
export function getSchedulePresets(now = new Date()) {
  const presets = [
    { key: 'in1h', label: 'In 1 Stunde', date: new Date(now.getTime() + 60 * 60_000) },
    { key: 'tonight', label: 'Heute, 20:00', date: atTime(now, 0, 20) },
    { key: 'tomorrowMorning', label: 'Morgen, 08:00', date: atTime(now, 1, 8) },
    { key: 'tomorrowEvening', label: 'Morgen, 18:00', date: atTime(now, 1, 18) },
  ];
  return presets.filter((preset) => isValidScheduleDate(preset.date, now));
}

export function isValidScheduleDate(date, now = new Date()) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return false;
  const lead = date.getTime() - now.getTime();
  return lead >= SCHEDULE_MIN_LEAD_MS && lead <= SCHEDULE_MAX_LEAD_MS;
}

/** A sensible start value for the custom picker: the next full hour, at least 1h ahead. */
export function getDefaultCustomScheduleDate(now = new Date()) {
  const date = new Date(now.getTime() + 60 * 60_000);
  date.setMinutes(0, 0, 0);
  if (date.getTime() - now.getTime() < 30 * 60_000) date.setHours(date.getHours() + 1);
  return date;
}

function pad(value) {
  return String(value).padStart(2, '0');
}

export function formatScheduleTime(value, now = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const startOfDay = (input) => new Date(input.getFullYear(), input.getMonth(), input.getDate()).getTime();
  const days = Math.round((startOfDay(date) - startOfDay(now)) / 86_400_000);
  if (days === 0) return `Heute, ${time}`;
  if (days === 1) return `Morgen, ${time}`;
  const datePart = `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.`;
  return `${date.getFullYear() === now.getFullYear() ? datePart : `${datePart}${date.getFullYear()}`}, ${time}`;
}
