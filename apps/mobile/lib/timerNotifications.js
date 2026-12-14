import { Platform } from 'react-native';

import { logger } from './logger';
import { getNotificationsModule } from '../features/community/push/pushNotifications';

// Local notifications for timers that keep running while Grow is in the background
// (Deep Work, Satzpause). They need no server and no push token, only the
// notification permission. A real live countdown on the lock screen would need a
// native Live Activity / foreground service, so we show the end time instead and
// notify once the timer is over.

const ANDROID_CHANNEL_ID = 'timers';
let channelReady = false;

async function ensureAndroidChannel(Notifications) {
  if (Platform.OS !== 'android' || channelReady) return;
  channelReady = true;
  try {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: 'Timer',
      importance: Notifications.AndroidImportance?.HIGH ?? 4,
    });
  } catch (error) {
    channelReady = false;
    logger.debug('[TimerNotifications] Channel setup failed:', error?.message ?? 'UNKNOWN');
  }
}

/** Asks for the permission once (only while it is still undetermined). */
export async function ensureTimerNotificationPermission() {
  const Notifications = getNotificationsModule();
  if (!Notifications) return false;
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status === 'granted') return true;
    if (status !== 'undetermined') return false;
    const result = await Notifications.requestPermissionsAsync();
    return result?.status === 'granted';
  } catch (error) {
    logger.debug('[TimerNotifications] Permission check failed:', error?.message ?? 'UNKNOWN');
    return false;
  }
}

async function hasPermission(Notifications) {
  try {
    const { status } = await Notifications.getPermissionsAsync();
    return status === 'granted';
  } catch {
    return false;
  }
}

export function formatClockTime(timestampMs) {
  const date = new Date(timestampMs);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** Cancels pending and removes shown notifications of one timer. */
export async function cancelTimerNotifications(key) {
  const Notifications = getNotificationsModule();
  if (!Notifications) return;
  const ids = [`${key}-running`, `${key}-end`];
  await Promise.all(ids.flatMap((id) => [
    Notifications.cancelScheduledNotificationAsync?.(id)?.catch?.(() => {}),
    Notifications.dismissNotificationAsync?.(id)?.catch?.(() => {}),
  ]));
}

/**
 * Shows a "läuft bis …" notification now and schedules one at `endsAt`.
 * Call it when the app goes to the background; cancel it when it comes back.
 */
export async function scheduleTimerNotifications(key, { endsAt, running, end }) {
  const Notifications = getNotificationsModule();
  if (!Notifications || !Number.isFinite(endsAt)) return;
  if (!(await hasPermission(Notifications))) return;
  await ensureAndroidChannel(Notifications);
  await cancelTimerNotifications(key);

  const now = Date.now();
  if (endsAt <= now + 1000) return;
  const channel = Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {};

  try {
    if (running) {
      await Notifications.scheduleNotificationAsync({
        identifier: `${key}-running`,
        content: { title: running.title, body: running.body, data: { type: 'timer', key } },
        trigger: Platform.OS === 'android' ? channel : null,
      });
    }
    if (end) {
      await Notifications.scheduleNotificationAsync({
        identifier: `${key}-end`,
        content: { title: end.title, body: end.body, sound: 'default', data: { type: 'timer', key } },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes?.DATE ?? 'date',
          date: new Date(endsAt),
          ...channel,
        },
      });
    }
  } catch (error) {
    logger.debug('[TimerNotifications] Scheduling failed:', error?.message ?? 'UNKNOWN');
  }
}
