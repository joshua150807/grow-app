import { sameFields } from './calendarMapping';

// Fehlen auf einmal so viele Kalendertermine, ist eher ein Konto neu geladen worden, als dass
// der Nutzer alle gelöscht hat. Dann löscht Grow nichts.
const MASS_MISSING_MIN = 5;

/** Berührt der verknüpfte Termin den abgeglichenen Zeitraum? */
export function isActiveLink(link, { start, end }) {
  return !link.detached && link.base.date <= end && (link.base.endDate ?? link.base.date) >= start;
}

/**
 * Vergleicht beide Seiten mit dem Stand des letzten Abgleichs und entscheidet, was zu tun ist.
 * Reine Funktion: Hier wird nichts gelesen oder geschrieben.
 *
 * @param plannerEvents  Map: Grow-ID → Felder (alle verknüpften und alle im Zeitraum)
 * @param calendarEvents [{ key, id, calendarId, writable, recurring, fields }]. `writable` ist
 *                        bei Serien false: Grow ändert oder löscht nie eine Wiederholung.
 * @param links          { [Grow-ID]: { eventId, calendarId, base } | { detached: true } }
 * @param calendarIds    Set der vorhandenen Kalender
 * @param pushIds        Set der Grow-IDs im Zeitraum, die im Kalender stehen sollen
 * @param range          { start, end } als Datum. Ältere Verknüpfungen ruhen.
 * @param preferPlannerId gerade in Grow gespeicherter Termin; er gewinnt bei einem Konflikt.
 *                        Sonst gewinnt der Kalender.
 */
export function planCalendarSync({
  plannerEvents,
  calendarEvents,
  links,
  calendarIds,
  pushIds,
  range,
  preferPlannerId = null,
}) {
  const actions = [];
  const used = new Set();
  const byId = new Map();
  for (const event of calendarEvents) {
    if (!byId.has(event.id)) byId.set(event.id, []);
    byId.get(event.id).push(event);
  }

  // Was aus dem Zeitraum gelaufen ist, wurde nicht geladen. Es darf nicht als gelöscht gelten.
  const linkEntries = Object.entries(links).filter(([plannerId, link]) => (
    isActiveLink(link, range) || (!link.detached && pushIds.has(plannerId))
  ));
  const found = new Map();
  const skipped = new Set();
  for (const [plannerId, link] of linkEntries) {
    const candidates = byId.get(link.eventId);
    if (!candidates) continue;
    // Serientermine haben für alle Wiederholungen dieselbe ID.
    const event = candidates.find((item) => item.fields.date === link.base.date)
      ?? candidates.find((item) => !item.recurring);
    if (!event) {
      // Aus dem Termin wurde eine Serie oder die Wiederholung ist verschoben: nicht raten.
      skipped.add(plannerId);
      continue;
    }
    found.set(plannerId, event);
    used.add(event.key);
  }

  const takeMatch = (fields) => {
    const match = calendarEvents.find((event) => (
      !used.has(event.key) && sameFields(event.fields, fields)
    ));
    if (match) used.add(match.key);
    return match ?? null;
  };

  const removedInCalendar = [];
  const unlinked = new Set();

  for (const [plannerId, link] of linkEntries) {
    if (skipped.has(plannerId)) continue;
    const planner = plannerEvents.get(plannerId);
    // Nach einem kompletten Neuladen vergibt iOS neue IDs. Dann hilft der Inhalt.
    const event = found.get(plannerId) ?? takeMatch(link.base);

    if (!planner && !event) {
      actions.push({ type: 'unlink', plannerId });
    } else if (!planner) {
      // In Grow gelöscht. Wurde er im Kalender inzwischen geändert, bleibt er dort stehen.
      if (event.writable && sameFields(event.fields, link.base)) {
        actions.push({ type: 'deleteCalendar', plannerId, event });
      } else {
        actions.push({ type: 'unlink', plannerId });
      }
    } else if (!event) {
      if (!calendarIds.has(link.calendarId) || !sameFields(planner, link.base)) {
        // Kalender entfernt oder in Grow geändert: neu eintragen statt löschen.
        actions.push({ type: 'unlink', plannerId });
        unlinked.add(plannerId);
      } else {
        removedInCalendar.push(plannerId);
      }
    } else if (sameFields(planner, event.fields)) {
      if (event.id !== link.eventId || !sameFields(planner, link.base)) {
        actions.push({ type: 'link', plannerId, event, fields: planner });
      }
    } else {
      const calendarChanged = !sameFields(event.fields, link.base);
      const plannerWins = !calendarChanged || plannerId === preferPlannerId;
      if (!plannerWins) {
        actions.push({ type: 'updatePlanner', plannerId, event, fields: event.fields });
      } else if (event.writable) {
        actions.push({ type: 'updateCalendar', plannerId, event, fields: planner });
      } else {
        // Nicht änderbar (Serie, abonnierter Kalender): eigenen Termin daneben eintragen.
        actions.push({ type: 'unlink', plannerId });
        unlinked.add(plannerId);
      }
    }
  }

  const suspicious = removedInCalendar.length >= MASS_MISSING_MIN
    && removedInCalendar.length * 2 > linkEntries.length;
  for (const plannerId of removedInCalendar) {
    actions.push({ type: suspicious ? 'detach' : 'deletePlanner', plannerId });
  }

  for (const [plannerId, fields] of plannerEvents) {
    if (!pushIds.has(plannerId) || (links[plannerId] && !unlinked.has(plannerId))) continue;
    // Schon von Hand im Kalender eingetragen: verknüpfen statt doppelt anlegen.
    const match = takeMatch(fields);
    actions.push(match
      ? { type: 'link', plannerId, event: match, fields }
      : { type: 'createCalendar', plannerId, fields });
  }

  return actions;
}
