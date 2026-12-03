import {
  isHealthDataAvailable,
  queryWorkoutSamples,
  requestAuthorization,
  WorkoutActivityType,
  WorkoutTypeIdentifier,
} from '@kingstinct/react-native-healthkit';
import { logger } from '../../../../lib/logger';
import { dedupeRuns, importWindowStart, mapHealthKitWorkout } from './runImportMapper';

// Nur Lesen. HealthKit verrät aus Datenschutzgründen nicht, ob Lesezugriff erteilt wurde:
// Bei Ablehnung liefert die Abfrage einfach keine Workouts.
const READ_TYPES = [WorkoutTypeIdentifier, 'HKQuantityTypeIdentifierDistanceWalkingRunning'];

export const HEALTH_PROVIDER = 'apple_health';
export const HEALTH_PROVIDER_LABEL = 'Apple Health';

export async function getHealthAvailability() {
  try {
    return isHealthDataAvailable() ? 'available' : 'unavailable';
  } catch (error) {
    logger.warn('[Running] HealthKit availability check failed', error);
    return 'unavailable';
  }
}

export async function requestHealthAccess() {
  if ((await getHealthAvailability()) !== 'available') return false;
  await requestAuthorization({ toRead: READ_TYPES });
  return true;
}

/** HealthKit gibt den Lesestatus nicht preis: null = unbekannt. */
export async function hasHealthAccess() {
  return null;
}

export async function readRecentRuns({ since = importWindowStart(), now = Date.now() } = {}) {
  const workouts = await queryWorkoutSamples({
    limit: 0,
    ascending: false,
    filter: {
      workoutActivityType: WorkoutActivityType.running,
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
