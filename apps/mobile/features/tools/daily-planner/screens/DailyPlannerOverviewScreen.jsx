import { useCallback, useMemo, useRef, useState } from 'react';
import { Stack, router, useFocusEffect } from 'expo-router';

import { getMonthEventDateMarkers, toDateStr } from '../utils/plannerUtils';
import { useDailyPlannerEvents } from '../hooks/useDailyPlannerEvents';
import { usePlannerCalendarSync } from '../hooks/usePlannerCalendarSync';
import { PlannerCalendar } from '../components/PlannerCalendar';
import { CalendarSyncCard } from '../components/CalendarSyncCard';

export default function DailyPlannerOverviewScreen() {
  const today = useRef(new Date()).current;
  const todayStr = toDateStr(today);

  const [currentYear, setCurrentYear] = useState(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(today.getMonth());

  const {
    monthEventDates,
    loadMonthEvents,
  } = useDailyPlannerEvents(currentYear, currentMonth, null);

  const monthPrefix = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`;
  const lastDay = String(new Date(currentYear, currentMonth + 1, 0).getDate()).padStart(2, '0');
  const { userId, externalEvents, sync } = usePlannerCalendarSync({
    startDate: `${monthPrefix}-01`,
    endDate: `${monthPrefix}-${lastDay}`,
    onPlannerChanged: loadMonthEvents,
  });

  const allEventDates = useMemo(() => new Set([
    ...monthEventDates,
    ...getMonthEventDateMarkers(externalEvents, currentYear, currentMonth),
  ]), [monthEventDates, externalEvents, currentYear, currentMonth]);

  useFocusEffect(
    useCallback(() => {
      loadMonthEvents?.();
      void sync();
    }, [loadMonthEvents, sync])
  );

  const openDay = useCallback((dateStr) => {
    if (!dateStr) return;

    router.push({
      pathname: '/tools/daily-planner/[dateStr]',
      params: { dateStr },
    });
  }, []);

  const prevMonth = useCallback(() => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear(year => year - 1);
      return;
    }

    setCurrentMonth(month => month - 1);
  }, [currentMonth]);

  const nextMonth = useCallback(() => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear(year => year + 1);
      return;
    }

    setCurrentMonth(month => month + 1);
  }, [currentMonth]);

  return (
    <>
      <Stack.Screen
        options={{
          gestureEnabled: true,
          fullScreenGestureEnabled: false,
        }}
      />
      <PlannerCalendar
        currentYear={currentYear}
        currentMonth={currentMonth}
        todayStr={todayStr}
        monthEventDates={allEventDates}
        onPrevMonth={prevMonth}
        onNextMonth={nextMonth}
        onOpenDay={openDay}
        footer={<CalendarSyncCard userId={userId} />}
      />
    </>
  );
}
