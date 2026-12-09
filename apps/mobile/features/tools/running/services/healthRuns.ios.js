import { logger } from '../../../../lib/logger';
import { createNativeLibraryLoader } from './healthNativeLoader';
import { dedupeRuns, importWindowStart, mapHealthKitWorkout } from './runImportMapper';

// Erst beim ersten Aufruf laden: Ältere Builds ohne das native Modul bekommen dieses JS per OTA.
const loadHealthKit = createNativeLibraryLoader(
  'NitroModules',
  () => require('@kingstinct/react-native-healthkit'),
);

// Nur Lesen. HealthKit verrät aus Datenschutzgründen nicht, ob Lesezugriff erteilt wurde:
// Bei Ablehnung liefert die Abfrage einfach keine Workouts.
const DISTANCE_TYPE = 'HKQuantityTypeIdentifierDistanceWalkingRunning';

export const HEALTH_PROVIDER = 'apple_health';
export const HEALTH_PROVIDER_LABEL = 'Apple Health';

/** 'available' | 'unavailable' | 'app_update_required' (Build ohne HealthKit-Modul) */
export async function getHealthAvailability() {
  const healthKit = loadHealthKit();
  if (!healthKit) return 'app_update_required';
  try {
    return healthKit.isHealthDataAvailable() ? 'available' : 'unavailable';
  } catch (error) {
    logger.warn('[Running] HealthKit availability check failed', error);
    return 'unavailable';
  }
}

export async function requestHealthAccess() {
  if ((await getHealthAvailability()) !== 'available') return false;
  const healthKit = loadHealthKit();
  await healthKit.requestAuthorization({ toRead: [healthKit.WorkoutTypeIdentifier, DISTANCE_TYPE] });
  return true;
}

/** HealthKit gibt den Lesestatus nicht preis: null = unbekannt. */
export async function hasHealthAccess() {
  return null;
}

export async function readRecentRuns({ since = importWindowStart(), now = Date.now() } = {}) {
  const healthKit = loadHealthKit();
  if (!healthKit) return [];
  const workouts = await healthKit.queryWorkoutSamples({
    limit: 0,
    ascending: false,
    filter: {
      workoutActivityType: healthKit.WorkoutActivityType.running,
      date: { startDate: since instanceof Date ? since : new Date(since) },
    },
  });
  return dedupeRuns(workouts.map((workout) => mapHealthKitWorkout(workout, { now })));
}

export function openHealthSettings() {
  // iOS bietet keinen Deep Link direkt in die Health-Berechtigungen; Nutzer gehen über
  // Health-App → Profil → Apps → Grow. Der UI-Text erklärt das.
  return false;
}
