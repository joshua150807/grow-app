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
  const runs = await Promise.all(workouts.map(async (workout) => {
    const run = mapHealthKitWorkout(workout, { now });
    if (!run || run.distance_meters) return run;
    // Newer iOS versions often leave totalDistance empty; the workout statistics have it.
    const meters = await readWorkoutDistance(workout);
    return meters ? mapHealthKitWorkout({ ...toPlainWorkout(workout), totalDistance: { unit: 'm', quantity: meters } }, { now }) : run;
  }));
  return dedupeRuns(runs);
}

async function readWorkoutDistance(workout) {
  try {
    const stats = await workout.getStatistic?.(DISTANCE_TYPE, 'm');
    const value = stats?.sumQuantity?.quantity;
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
  } catch (error) {
    logger.debug('[Running] Workout distance statistic unavailable', error?.message);
    return null;
  }
}

function toPlainWorkout(workout) {
  return {
    uuid: workout.uuid,
    sourceRevision: workout.sourceRevision,
    startDate: workout.startDate,
    endDate: workout.endDate,
    duration: workout.duration,
  };
}

export function openHealthSettings() {
  // iOS bietet keinen Deep Link direkt in die Health-Berechtigungen; Nutzer gehen über
  // Health-App → Profil → Apps → Grow. Der UI-Text erklärt das.
  return false;
}
