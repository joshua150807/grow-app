import AsyncStorage from '@react-native-async-storage/async-storage';

import { logger } from '../../../../lib/logger';
import { isOfflineNow } from '../../../../lib/offline/offlineGuard';
import { supabase } from '../../../../services/supabaseClient';
import { invalidatePlannerEventCaches } from '../cache/plannerCache';
import { addCalendarDays, dateStringToLocalDate, eventOverlapsDate, toDateStr } from '../utils/plannerUtils';
import { plannerRowToFields } from './calendarMapping';
import { isActiveLink, planCalendarSync } from './calendarSyncPlan';
import {
  createDeviceEvent,
  deleteDeviceEvent,
  getDeviceCalendars,
  hasCalendarPermission,
  isDeviceCalendarAvailable,
  listDeviceEvents,
  pickDefaultCalendar,
  requestCalendarPermission,
  updateDeviceEvent,
} from './deviceCalendar';
import { deleteEvent, getEventsByIds, getEventsForRange, updateEvent } from './planner';

/**
 * Hält Tagesplaner und Gerätekalender gleich. Fremde Kalendertermine werden nur angezeigt und
 * nie gespeichert oder hochgeladen. Einstellungen und Verknüpfungen liegen pro Nutzer auf dem
 * Gerät, weil Kalender-IDs nur dort gelten.
 */
const STORAGE_PREFIX = '@planner_calendar_sync_v1:';
const PAST_DAYS = 30;
const FUTURE_DAYS = 365;
// So weit wird ein verschobener Termin gesucht, bevor er als gelöscht gilt. EventKit erlaubt
// höchstens vier Jahre pro Abfrage.
const SEARCH_PAST_DAYS = 365;
const SEARCH_FUTURE_DAYS = 3 * 365;

const listeners = new Set();
let queue = Promise.resolve();

function enqueue(operation) {
  const result = queue.then(operation);
  queue = result.catch(() => {});
  return result;
}

export function subscribeCalendarSync(listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function notify() {
  listeners.forEach((listener) => listener());
}

async function readState(userId) {
  let stored = null;
  try {
    stored = JSON.parse(await AsyncStorage.getItem(STORAGE_PREFIX + userId));
  } catch {
    // Unlesbar: wie nicht verbunden behandeln. Beim Verbinden wird neu verknüpft.
  }
  return {
    enabled: stored?.enabled === true,
    calendarId: stored?.calendarId ?? null,
    links: stored?.links ?? {},
  };
}

function writeState(userId, state) {
  return AsyncStorage.setItem(STORAGE_PREFIX + userId, JSON.stringify(state));
}

async function getSessionUserId() {
  const { data: { session } = {} } = await supabase.auth.getSession();
  return session?.user?.id ?? null;
}

async function loadPlannerSide(userId, links, range) {
  const rows = await getEventsForRange(range.start, range.end, userId);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const pushIds = new Set(byId.keys());
  const missing = Object.keys(links).filter((id) => !byId.has(id) && isActiveLink(links[id], range));
  for (const row of await getEventsByIds(missing, userId)) byId.set(row.id, row);

  // Ohne gültige Anmeldung liefert die Datenbank leere Listen statt Fehler. Das darf nie so
  // aussehen, als wären alle Termine gelöscht.
  if ((await getSessionUserId()) !== userId) throw new Error('PLANNER_SYNC_SESSION_CHANGED');
  return { rows: byId, pushIds };
}

async function loadCalendarSide(links, today, range) {
  const calendars = await getDeviceCalendars();
  const load = (past, future) => listDeviceEvents(
    calendars,
    dateStringToLocalDate(addCalendarDays(today, -past)),
    dateStringToLocalDate(addCalendarDays(today, future)),
  );
  let events = await load(PAST_DAYS + 1, FUTURE_DAYS + 1);
  const ids = new Set(events.map((event) => event.id));
  if (Object.values(links).some((link) => isActiveLink(link, range) && !ids.has(link.eventId))) {
    events = await load(SEARCH_PAST_DAYS, SEARCH_FUTURE_DAYS);
  }
  return { calendars, events };
}

async function applyAction(action, { userId, rows, links, target }) {
  const { type, plannerId, event, fields } = action;
  const row = rows.get(plannerId);
  switch (type) {
    case 'link':
      links[plannerId] = { eventId: event.id, calendarId: event.calendarId, base: fields };
      return null;
    case 'unlink':
      delete links[plannerId];
      return null;
    case 'detach':
      links[plannerId] = { detached: true };
      return null;
    case 'createCalendar': {
      if (!target) return null;
      const created = await createDeviceEvent(target, fields);
      links[plannerId] = { eventId: created.id, calendarId: created.calendarId, base: fields };
      return null;
    }
    case 'updateCalendar':
      await updateDeviceEvent(event, fields);
      links[plannerId] = { eventId: event.id, calendarId: event.calendarId, base: fields };
      return null;
    case 'deleteCalendar':
      await deleteDeviceEvent(event);
      delete links[plannerId];
      return null;
    case 'updatePlanner': {
      const updated = await updateEvent({
        id: plannerId, ...fields, color: row.color, expectedUserId: userId,
      });
      links[plannerId] = { eventId: event.id, calendarId: event.calendarId, base: fields };
      return [row, updated];
    }
    case 'deletePlanner':
      await deleteEvent(plannerId, userId);
      delete links[plannerId];
      return [row];
    default:
      return null;
  }
}

async function runSync(userId, preferPlannerId) {
  if (!userId || !isDeviceCalendarAvailable() || isOfflineNow()) return;
  const state = await readState(userId);
  if (!state.enabled || !(await hasCalendarPermission())) return;
  if ((await getSessionUserId()) !== userId) return;

  const today = toDateStr(new Date());
  const range = {
    start: addCalendarDays(today, -PAST_DAYS),
    end: addCalendarDays(today, FUTURE_DAYS),
  };
  const { rows, pushIds } = await loadPlannerSide(userId, state.links, range);
  const { calendars, events } = await loadCalendarSide(state.links, today, range);
  // Kalender lassen sich nicht lesen oder es gibt keine: nichts verändern.
  if (calendars.length === 0) return;

  const actions = planCalendarSync({
    plannerEvents: new Map([...rows].map(([id, row]) => [id, plannerRowToFields(row)])),
    calendarEvents: events,
    links: state.links,
    calendarIds: new Set(calendars.map((item) => item.id)),
    pushIds,
    range,
    preferPlannerId,
  });
  if (actions.length === 0) return;

  const target = calendars.find((item) => item.writable && item.id === state.calendarId)
    ?? pickDefaultCalendar(calendars);
  const links = { ...state.links };
  const changedRows = [];
  for (const action of actions) {
    try {
      const changed = await applyAction(action, { userId, rows, links, target });
      if (changed) changedRows.push(...changed);
    } catch (error) {
      // Ein einzelner Termin (z. B. fremde Einladung) darf den Rest nicht aufhalten. Die alte
      // Verknüpfung bleibt, der nächste Abgleich versucht es erneut.
      logger.debug('[PlannerCalendarSync] Aktion fehlgeschlagen:', action.type, error?.code ?? 'UNKNOWN');
    }
  }
  await writeState(userId, { ...state, links });
  if (changedRows.length > 0) invalidatePlannerEventCaches(userId, changedRows);
  notify();
}

/** Gleicht ab, wenn der Nutzer den Kalender verbunden hat. Wirft nie. */
export function syncPlannerCalendar(userId, { preferPlannerId = null } = {}) {
  return enqueue(() => runSync(userId, preferPlannerId)).catch((error) => {
    logger.debug('[PlannerCalendarSync] Abgleich fehlgeschlagen:', error?.code ?? error?.message ?? 'UNKNOWN');
  });
}

/** Fragt bei Bedarf nach dem Zugriff und startet den Abgleich. Gibt zurück, ob er erlaubt ist. */
export async function connectPlannerCalendar(userId) {
  if (!(await requestCalendarPermission())) return false;
  await enqueue(async () => {
    const state = await readState(userId);
    await writeState(userId, { ...state, enabled: true });
  });
  notify();
  await syncPlannerCalendar(userId);
  return true;
}

/**
 * Trennt die Verbindung, alle Termine bleiben auf beiden Seiten. Die Verknüpfungen werden
 * vergessen: Räumt der Nutzer danach den Kalender auf, löscht ein späteres Verbinden nichts.
 */
export async function disconnectPlannerCalendar(userId) {
  await enqueue(async () => {
    const state = await readState(userId);
    await writeState(userId, { ...state, enabled: false, links: {} });
  });
  notify();
}

export async function setPlannerTargetCalendar(userId, calendarId) {
  await enqueue(async () => {
    const state = await readState(userId);
    await writeState(userId, { ...state, calendarId });
  });
  notify();
}

/** Zustand für die Einstellungen im Tagesplaner. */
export async function getPlannerCalendarStatus(userId) {
  if (!userId || !isDeviceCalendarAvailable()) return { available: false, connected: false, calendars: [] };
  const state = await readState(userId);
  if (!state.enabled || !(await hasCalendarPermission())) {
    return { available: true, connected: false, calendars: [] };
  }
  const calendars = await getDeviceCalendars();
  const writable = calendars.filter((item) => item.writable);
  const target = writable.find((item) => item.id === state.calendarId) ?? pickDefaultCalendar(calendars);
  return {
    available: true,
    connected: true,
    targetId: target?.id ?? null,
    calendars: writable.map(({ id, title, accountName, color }) => ({ id, title, accountName, color })),
  };
}

/** Termine, die nur im Gerätekalender stehen, im Format des Tagesplaners. */
export async function getExternalCalendarEvents(userId, startDate, endDate) {
  if (!userId || !isDeviceCalendarAvailable()) return [];
  const state = await readState(userId);
  if (!state.enabled || !(await hasCalendarPermission())) return [];

  const linked = new Set(Object.values(state.links)
    .filter((link) => !link.detached)
    .map((link) => `${link.eventId}:${link.base.date}`));
  const events = await listDeviceEvents(
    await getDeviceCalendars(),
    dateStringToLocalDate(startDate),
    dateStringToLocalDate(addCalendarDays(endDate, 1)),
  );
  return events
    .filter((event) => !linked.has(`${event.id}:${event.fields.date}`))
    .map((event) => ({
      id: `calendar:${event.key}`,
      title: event.fields.title,
      date: event.fields.date,
      end_date: event.fields.endDate,
      start_time: event.fields.startTime,
      end_time: event.fields.endTime,
      color: event.color ?? '#8E8E93',
      isExternal: true,
      isAllDay: event.allDay,
      deviceEvent: event,
    }))
    // Android zählt ganztägige Termine in UTC und liefert deshalb auch Nachbartage.
    .filter((event) => (startDate === endDate
      ? eventOverlapsDate(event, startDate)
      : (event.end_date ?? event.date) >= startDate && event.date <= endDate));
}

/** Der Kalendertermin zu einem Grow-Termin, null ohne Verknüpfung. */
export async function findLinkedDeviceEvent(userId, plannerId) {
  if (!isDeviceCalendarAvailable()) return null;
  const { enabled, links } = await readState(userId);
  const link = links[plannerId];
  if (!enabled || !link || link.detached || !(await hasCalendarPermission())) return null;
  const events = await listDeviceEvents(
    await getDeviceCalendars(),
    dateStringToLocalDate(link.base.date),
    dateStringToLocalDate(addCalendarDays(link.base.date, 1)),
  );
  return events.find((event) => event.id === link.eventId) ?? null;
}
