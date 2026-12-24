import { addCalendarDays, isValidDateString, localDateToDateString } from '../utils/plannerUtils';

// Grow speichert Termine als Datum + Uhrzeit ohne Zeitzone, der Kalender als Zeitpunkte.
// Ganztägig ist in Grow 00:00–23:59.
export const ALL_DAY_START = '00:00';
export const ALL_DAY_END = '23:59';
const UNTITLED = 'Ohne Titel';

function toTime(date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function toLocalDate(dateStr, time) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(year, month - 1, day, hours, minutes, 0, 0);
}

/** Die Felder, die in beide Richtungen abgeglichen werden. */
export function plannerRowToFields(row) {
  return {
    title: (row.title ?? '').trim() || UNTITLED,
    date: row.date,
    endDate: row.end_date && row.end_date !== row.date ? row.end_date : null,
    startTime: row.start_time.slice(0, 5),
    endTime: row.end_time.slice(0, 5),
  };
}

export function sameFields(a, b) {
  return a.title === b.title
    && a.date === b.date
    && a.endDate === b.endDate
    && a.startTime === b.startTime
    && a.endTime === b.endTime;
}

export function isAllDayFields({ startTime, endTime }) {
  return startTime === ALL_DAY_START && endTime === ALL_DAY_END;
}

/** Kalendertermin → Grow-Felder, null bei unbrauchbaren Daten. */
export function calendarEventToFields(event, platform) {
  const start = new Date(event.startDate);
  let end = new Date(event.endDate ?? event.startDate);
  if (Number.isNaN(start.getTime())) return null;
  if (Number.isNaN(end.getTime()) || end < start) end = start;
  const title = (event.title ?? '').trim() || UNTITLED;

  let date;
  let endDate;
  let startTime = ALL_DAY_START;
  let endTime = ALL_DAY_END;
  if (event.allDay && platform === 'android') {
    // Android: Mitternacht UTC, das Ende ist der Tag danach.
    date = start.toISOString().slice(0, 10);
    endDate = new Date(Math.max(start.getTime(), end.getTime() - 1)).toISOString().slice(0, 10);
  } else {
    date = localDateToDateString(start);
    endDate = localDateToDateString(end);
    if (!event.allDay) {
      startTime = toTime(start);
      endTime = toTime(end);
      // Endet genau um Mitternacht: gehört noch ganz zum Vortag.
      if (endTime === '00:00' && endDate > date) {
        endDate = addCalendarDays(endDate, -1);
        endTime = '23:59';
      }
    }
  }
  if (!isValidDateString(date) || !isValidDateString(endDate)) return null;
  return { title, date, endDate: endDate > date ? endDate : null, startTime, endTime };
}

/** Grow-Felder → Angaben zum Anlegen oder Ändern im Kalender. */
export function fieldsToCalendarDetails(fields, platform) {
  const lastDate = fields.endDate ?? fields.date;
  if (isAllDayFields(fields)) {
    if (platform === 'android') {
      return {
        title: fields.title,
        allDay: true,
        startDate: new Date(`${fields.date}T00:00:00.000Z`),
        endDate: new Date(`${addCalendarDays(lastDate, 1)}T00:00:00.000Z`),
        timeZone: 'UTC',
        endTimeZone: 'UTC',
      };
    }
    return {
      title: fields.title,
      allDay: true,
      startDate: toLocalDate(fields.date, ALL_DAY_START),
      endDate: toLocalDate(lastDate, ALL_DAY_END),
    };
  }
  return {
    title: fields.title,
    allDay: false,
    startDate: toLocalDate(fields.date, fields.startTime),
    endDate: toLocalDate(lastDate, fields.endTime),
  };
}

/** Ausschnitt eines Termins an einem Tag, z. B. 22:00–02:00 als 22:00–23:59 und 00:00–02:00. */
export function clipFieldsToDay(fields, dateStr) {
  const lastDate = fields.endDate ?? fields.date;
  return {
    startTime: dateStr > fields.date ? ALL_DAY_START : fields.startTime,
    endTime: dateStr < lastDate ? ALL_DAY_END : fields.endTime,
  };
}

export function isOvernight(fields) {
  return fields.endDate != null && fields.endTime <= fields.startTime;
}
