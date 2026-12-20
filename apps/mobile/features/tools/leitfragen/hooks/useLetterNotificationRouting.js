import { useEffect, useRef } from 'react';
import { router } from 'expo-router';

import { registerBeforeSignOutTask } from '../../../../services/authSession';
import { getNotificationsModule } from '../../../community/push/pushNotifications';
import {
  LETTER_NOTIFICATION_TYPE,
  LETTER_ROUTE,
  cancelAllLetterNotifications,
} from '../services/letterNotifications';

// Im Tab-Layout eingehängt (nur eingeloggt), unabhängig von Community:
// Tippen auf „Ein Brief von dir ist angekommen“ öffnet den Brief, auch aus dem Kaltstart.
// Die Face-ID-Sperre der Leitfragen greift dort wie überall.
export function useLetterNotificationRouting({ userId }) {
  const handledIds = useRef(new Set());

  useEffect(() => {
    if (!userId) return undefined;
    const Notifications = getNotificationsModule();
    if (!Notifications) return undefined;

    let active = true;
    const openFromResponse = (response) => {
      const data = response?.notification?.request?.content?.data;
      if (data?.type !== LETTER_NOTIFICATION_TYPE) return;
      const id = response?.notification?.request?.identifier;
      if (id && handledIds.current.has(id)) return;
      if (id) handledIds.current.add(id);
      router.push(LETTER_ROUTE);
    };

    Notifications.getLastNotificationResponseAsync?.()
      .then((response) => {
        if (active && response) openFromResponse(response);
      })
      .catch(() => {});

    const subscription = Notifications.addNotificationResponseReceivedListener(openFromResponse);
    const unregisterLogoutTask = registerBeforeSignOutTask(cancelAllLetterNotifications);

    return () => {
      active = false;
      subscription?.remove?.();
      unregisterLogoutTask();
    };
  }, [userId]);
}
