import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';

import { logger } from '../../../../lib/logger';
import { getCurrentUserId } from '../../../../services/authUser';
import {
  findLinkedDeviceEvent,
  getExternalCalendarEvents,
  subscribeCalendarSync,
  syncPlannerCalendar,
} from '../services/calendarSync';
import { openDeviceEvent } from '../services/deviceCalendar';

function logError(error) {
  logger.debug('[PlannerCalendarSync]', error?.code ?? 'UNKNOWN');
}

/** Termine aus dem Gerätekalender für einen Zeitraum, plus Abgleich mit dem Tagesplaner. */
export function usePlannerCalendarSync({ startDate, endDate, onPlannerChanged }) {
  const [userId, setUserId] = useState(null);
  const [externalEvents, setExternalEvents] = useState([]);
  const requestRef = useRef(0);
  const onPlannerChangedRef = useRef(onPlannerChanged);
  onPlannerChangedRef.current = onPlannerChanged;

  useEffect(() => {
    let active = true;
    getCurrentUserId().then((id) => { if (active) setUserId(id); }).catch(logError);
    return () => { active = false; };
  }, []);

  const loadExternal = useCallback(async () => {
    const requestId = ++requestRef.current;
    try {
      const events = await getExternalCalendarEvents(userId, startDate, endDate);
      if (requestId === requestRef.current) setExternalEvents(events);
    } catch (error) {
      logError(error);
      if (requestId === requestRef.current) setExternalEvents([]);
    }
  }, [userId, startDate, endDate]);

  useEffect(() => {
    setExternalEvents([]);
    void loadExternal();
    const unsubscribe = subscribeCalendarSync(() => {
      void loadExternal();
      void onPlannerChangedRef.current?.();
    });
    // Den Abgleich beim Zurückkehren startet das Root-Layout. Neue fremde Termine ändern in
    // Grow aber nichts und müssen hier selbst nachgeladen werden.
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') void loadExternal();
    });
    return () => {
      requestRef.current += 1;
      unsubscribe();
      subscription.remove();
    };
  }, [loadExternal]);

  const sync = useCallback(async (options) => {
    if (!userId) return;
    await syncPlannerCalendar(userId, options);
    await loadExternal();
  }, [userId, loadExternal]);

  const openExternalEvent = useCallback(async (event) => {
    try {
      await openDeviceEvent(event.deviceEvent);
    } catch (error) {
      logError(error);
      Alert.alert('Termin nicht gefunden', 'Der Termin wurde im Kalender geändert oder gelöscht.');
    }
    await sync();
  }, [sync]);

  /** Öffnet den verknüpften Kalendertermin. false, wenn es keinen gibt. */
  const openLinkedEvent = useCallback(async (plannerId) => {
    try {
      const event = await findLinkedDeviceEvent(userId, plannerId);
      if (!event) return false;
      await openDeviceEvent(event);
    } catch (error) {
      logError(error);
      return false;
    }
    await sync();
    return true;
  }, [userId, sync]);

  return { userId, externalEvents, sync, openExternalEvent, openLinkedEvent };
}
