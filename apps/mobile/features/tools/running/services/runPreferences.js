import AsyncStorage from '@react-native-async-storage/async-storage';
import { logger } from '../../../../lib/logger';
import { DEFAULT_TRACKER_APP_ID, TRACKER_APPS } from '../data/trackerApps';

const TRACKER_APP_KEY = 'grow.running.trackerApp.v1';
// iOS verrät nicht, ob Lesezugriff erteilt wurde. Wir merken uns deshalb, dass der Nutzer
// die Verbindung angestoßen hat, und synchronisieren dann automatisch.
const HEALTH_LINKED_KEY = 'grow.running.healthLinked.v1';

export async function loadTrackerAppId(storage = AsyncStorage) {
  try {
    const value = await storage.getItem(TRACKER_APP_KEY);
    return TRACKER_APPS.some((app) => app.id === value) ? value : DEFAULT_TRACKER_APP_ID;
  } catch (error) {
    logger.warn('[Running] Tracker app preference could not be loaded', error);
    return DEFAULT_TRACKER_APP_ID;
  }
}

export async function saveTrackerAppId(id, storage = AsyncStorage) {
  if (!TRACKER_APPS.some((app) => app.id === id)) return;
  try {
    await storage.setItem(TRACKER_APP_KEY, id);
  } catch (error) {
    logger.warn('[Running] Tracker app preference could not be saved', error);
  }
}

export async function loadHealthLinked(storage = AsyncStorage) {
  try {
    return (await storage.getItem(HEALTH_LINKED_KEY)) === 'true';
  } catch (error) {
    logger.warn('[Running] Health link flag could not be loaded', error);
    return false;
  }
}

export async function saveHealthLinked(linked, storage = AsyncStorage) {
  try {
    if (linked) {
      await storage.setItem(HEALTH_LINKED_KEY, 'true');
    } else {
      await storage.removeItem(HEALTH_LINKED_KEY);
    }
  } catch (error) {
    logger.warn('[Running] Health link flag could not be saved', error);
  }
}
