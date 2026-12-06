import { useEffect, useRef } from 'react';
import { router } from 'expo-router';

import { logger } from '../../../lib/logger';
import { registerBeforeSignOutTask } from '../../../services/authSession';
import { getNotificationRoute } from './notificationRoutes';
import {
  configureNotificationHandling,
  getNotificationsModule,
  registerPushToken,
  unregisterPushToken,
} from './pushNotifications';

/**
 * Mounted once in the tabs layout (only when logged in):
 * - configures foreground handling and Android channels
 * - refreshes the device token if permission was already granted (no prompt here)
 * - opens the right screen when a notification is tapped, also from a cold start
 * - unregisters the token before logout
 */
export function useCommunityPush({ enabled, userId }) {
  const handledResponseIds = useRef(new Set());

  useEffect(() => {
    if (!enabled || !userId) return undefined;
    const Notifications = getNotificationsModule();
    if (!Notifications) return undefined;

    let active = true;
    const openFromResponse = (response) => {
      const id = response?.notification?.request?.identifier;
      if (id && handledResponseIds.current.has(id)) return;
      if (id) handledResponseIds.current.add(id);
      const route = getNotificationRoute(response?.notification?.request?.content?.data);
      if (route) router.push(route);
    };

    void configureNotificationHandling();
    void registerPushToken();

    Notifications.getLastNotificationResponseAsync?.()
      .then((response) => {
        if (active && response) openFromResponse(response);
      })
      .catch((error) => logger.debug('[Push] Last response failed:', error?.message ?? 'UNKNOWN'));

    const subscription = Notifications.addNotificationResponseReceivedListener(openFromResponse);
    const unregisterLogoutTask = registerBeforeSignOutTask(unregisterPushToken);

    return () => {
      active = false;
      subscription?.remove?.();
      unregisterLogoutTask();
    };
  }, [enabled, userId]);
}
