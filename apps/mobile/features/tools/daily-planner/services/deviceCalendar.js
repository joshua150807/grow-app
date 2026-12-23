import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

import { calendarEventToFields, fieldsToCalendarDetails } from './calendarMapping';

/**
 * Kalender des Geräts (Apple Kalender auf iOS, Google Kalender & Co. auf Android). Auf dem
 * iPhone gehören auch Google-Konten dazu, die in den iOS-Einstellungen eingerichtet sind.
 */
function loadCalendar() {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  // Fehlt das native Modul (alter Build), würde schon der Import scheitern.
  if (!requireOptionalNativeModule('CalendarNext')) return null;
  return require('expo-calendar');
}

export function isDeviceCalendarAvailable() {
  return loadCalendar() != null;
}

export async function hasCalendarPermission() {
  const calendar = loadCalendar();
  return calendar ? (await calendar.getCalendarPermissions()).granted === true : false;
}

export async function requestCalendarPermission() {
  const calendar = loadCalendar();
  return calendar ? (await calendar.requestCalendarPermissions()).granted === true : false;
}

export async function getDeviceCalendars() {
  const calendar = loadCalendar();
  if (!calendar) return [];
  const calendars = await calendar.getCalendars(calendar.EntityTypes?.EVENT ?? 'event');
  return calendars.map((item) => ({
    id: item.id,
    title: item.title,
    accountName: item.source?.name ?? null,
    color: item.color ?? null,
    writable: item.allowsModifications === true,
    isPrimary: item.isPrimary === true,
    native: item,
  }));
}

/** Der Kalender, in den das Gerät neue Termine einträgt. null, wenn es keinen beschreibbaren gibt. */
export function pickDefaultCalendar(calendars) {
  const writable = calendars.filter((item) => item.writable);
  if (Platform.OS === 'ios') {
    try {
      const { id } = loadCalendar().getDefaultCalendarSync();
      const systemDefault = writable.find((item) => item.id === id);
      if (systemDefault) return systemDefault;
    } catch {
      // Kein Standardkalender eingerichtet.
    }
  }
  return writable.find((item) => item.isPrimary) ?? writable[0] ?? null;
}

export async function listDeviceEvents(calendars, startDate, endDate) {
  if (calendars.length === 0) return [];
  const byId = new Map(calendars.map((item) => [item.id, item]));
  const { ExpoCalendarEvent, listEvents } = loadCalendar();
  const events = await listEvents([...byId.keys()], startDate, endDate);
  const result = [];
  for (const native of events) {
    // listEvents() liefert rohe native Objekte. Erst mit diesem Prototyp wandelt update()
    // Datumswerte um, so wie es das Paket bei seinen anderen Abfragen selbst macht.
    Object.setPrototypeOf(native, ExpoCalendarEvent.prototype);
    const owner = byId.get(native.calendarId);
    if (!owner || native.status === 'canceled') continue;
    const fields = calendarEventToFields({
      title: native.title,
      startDate: native.startDate,
      endDate: native.endDate,
      allDay: native.allDay,
    }, Platform.OS);
    if (!fields) continue;
    const id = String(native.id);
    const recurring = native.recurrenceRule != null || native.originalId != null;
    result.push({
      key: `${id}:${fields.date}:${fields.startTime}`,
      id,
      calendarId: owner.id,
      writable: owner.writable && !recurring,
      recurring,
      color: owner.color,
      allDay: native.allDay === true,
      fields,
      native,
    });
  }
  return result;
}

export async function createDeviceEvent(calendar, fields) {
  const created = await calendar.native.createEvent(fieldsToCalendarDetails(fields, Platform.OS));
  return { id: String(created.id), calendarId: calendar.id };
}

export async function updateDeviceEvent(event, fields) {
  await event.native.update(fieldsToCalendarDetails(fields, Platform.OS));
}

export async function deleteDeviceEvent(event) {
  await event.native.delete();
}

/** Öffnet den Termin im Kalender-Fenster des Systems, dort auch zum Bearbeiten und Löschen. */
export async function openDeviceEvent(event) {
  await event.native.openInCalendar({ allowsEditing: true });
}
