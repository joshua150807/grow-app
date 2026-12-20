import { Platform } from 'react-native';

import { logger } from '../../../../lib/logger';
import { getNotificationsModule } from '../../../community/push/pushNotifications';

// Lokale Benachrichtigung zum Stichtag des Briefs. Kein Push-Token, kein Server-Job nötig.
// Der Text verrät nie den Inhalt des Briefs.

export const LETTER_NOTIFICATION_TYPE = 'leitfragen_letter';
export const LETTER_ROUTE = '/tools/leitfragen/brief';
const IDENTIFIER_PREFIX = 'leitfragen-letter-';
const ANDROID_CHANNEL = 'letters';

function identifierFor(letterId) {
  return `${IDENTIFIER_PREFIX}${letterId}`;
}

async function ensureAndroidChannel(Notifications) {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL, {
      name: 'Brief an dich',
      importance: Notifications.AndroidImportance?.DEFAULT ?? 3,
    });
  } catch (error) {
    logger.debug('[Letter] Channel setup failed:', error?.message ?? 'UNKNOWN');
  }
}

async function scheduleLetter(Notifications, letter) {
  const date = new Date(letter.deliverAt);
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) return;

  await ensureAndroidChannel(Notifications);
  // Gleiche Kennung: erneutes Planen ersetzt die alte Benachrichtigung statt sie zu verdoppeln.
  await Notifications.scheduleNotificationAsync({
    identifier: identifierFor(letter.id),
    content: {
      title: 'Ein Brief von dir ist angekommen',
      body: 'Du hast ihn dir vor einiger Zeit geschrieben. Öffne ihn in den Leitfragen.',
      data: { type: LETTER_NOTIFICATION_TYPE },
      sound: 'default',
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes?.DATE ?? 'date',
      date,
      ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL } : {}),
    },
  });
}

async function getGrantedModule({ ask }) {
  const Notifications = getNotificationsModule();
  if (!Notifications) return null;

  try {
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted' && ask && status !== 'denied') {
      ({ status } = await Notifications.requestPermissionsAsync());
    }
    return status === 'granted' ? Notifications : null;
  } catch {
    return null;
  }
}

// Beim Versiegeln: fragt einmal nach der Erlaubnis. Ergebnis true = Benachrichtigung geplant.
export async function scheduleLetterNotification(letter) {
  const Notifications = await getGrantedModule({ ask: true });
  if (!Notifications) return false;
  try {
    await scheduleLetter(Notifications, letter);
    return true;
  } catch (error) {
    logger.debug('[Letter] Scheduling failed:', error?.message ?? 'UNKNOWN');
    return false;
  }
}

// Gleicht die geplanten Benachrichtigungen mit den Briefen vom Server ab
// (z. B. nach Neuinstallation oder auf einem neuen Gerät). Fragt nie nach der Erlaubnis.
export async function syncLetterNotifications(letters) {
  const Notifications = await getGrantedModule({ ask: false });
  if (!Notifications) return;

  try {
    const sealed = letters.filter(letter => letter.sealed);
    const wanted = new Set(sealed.map(letter => identifierFor(letter.id)));
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const existing = new Set();

    await Promise.all(scheduled
      .filter(entry => entry?.identifier?.startsWith(IDENTIFIER_PREFIX))
      .map((entry) => {
        if (wanted.has(entry.identifier)) {
          existing.add(entry.identifier);
          return null;
        }
        return Notifications.cancelScheduledNotificationAsync(entry.identifier);
      }));

    await Promise.all(sealed
      .filter(letter => !existing.has(identifierFor(letter.id)))
      .map(letter => scheduleLetter(Notifications, letter)));
  } catch (error) {
    logger.debug('[Letter] Sync failed:', error?.message ?? 'UNKNOWN');
  }
}

export async function cancelLetterNotification(letterId) {
  const Notifications = getNotificationsModule();
  if (!Notifications) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(identifierFor(letterId));
  } catch {
    // Nichts geplant.
  }
}

// Vor dem Abmelden: der nächste Nutzer auf diesem Gerät soll keine fremde Erinnerung bekommen.
export async function cancelAllLetterNotifications() {
  const Notifications = getNotificationsModule();
  if (!Notifications) return;
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(scheduled
      .filter(entry => entry?.identifier?.startsWith(IDENTIFIER_PREFIX))
      .map(entry => Notifications.cancelScheduledNotificationAsync(entry.identifier)));
  } catch {
    // Ignorieren.
  }
}
