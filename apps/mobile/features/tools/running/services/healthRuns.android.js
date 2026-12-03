import {
  aggregateRecord,
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  openHealthConnectSettings,
  readRecords,
  requestPermission,
  SdkAvailabilityStatus,
} from 'react-native-health-connect';
import { logger } from '../../../../lib/logger';
import {
  dedupeRuns,
  HEALTH_CONNECT_RUNNING_TYPES,
  importWindowStart,
  mapHealthConnectSession,
} from './runImportMapper';

// Nur Lesen. Ohne READ_HEALTH_DATA_HISTORY liefert Health Connect maximal 30 Tage vor
// der ersten Freigabe – passend zum Import-Fenster von RUN_IMPORT_LOOKBACK_DAYS.
const READ_PERMISSIONS = [
  { accessType: 'read', recordType: 'ExerciseSession' },
  { accessType: 'read', recordType: 'Distance' },
];
const PAGE_SIZE = 200;
const MAX_PAGES = 10;

export const HEALTH_PROVIDER = 'health_connect';
export const HEALTH_PROVIDER_LABEL = 'Health Connect';

let initialized = false;

async function ensureInitialized() {
  if (initialized) return true;
  initialized = await initialize();
  return initialized;
}

/** 'available' | 'update_required' | 'unavailable' */
export async function getHealthAvailability() {
  try {
    const status = await getSdkStatus();
    if (status === SdkAvailabilityStatus.SDK_AVAILABLE) return 'available';
    if (status === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) return 'update_required';
    return 'unavailable';
  } catch (error) {
    logger.warn('[Running] Health Connect availability check failed', error);
    return 'unavailable';
  }
}

function hasExercisePermission(granted) {
  return (granted || []).some((permission) => (
    permission?.accessType === 'read' && permission?.recordType === 'ExerciseSession'
  ));
}

export async function requestHealthAccess() {
  if ((await getHealthAvailability()) !== 'available') return false;
  if (!(await ensureInitialized())) return false;
  const granted = await requestPermission(READ_PERMISSIONS);
  return hasExercisePermission(granted);
}

export async function hasHealthAccess() {
  if ((await getHealthAvailability()) !== 'available') return false;
  if (!(await ensureInitialized())) return false;
  return hasExercisePermission(await getGrantedPermissions());
}

async function aggregateForSession(record) {
  const timeRangeFilter = { operator: 'between', startTime: record.startTime, endTime: record.endTime };
  const origin = record.metadata?.dataOrigin;
  const dataOriginFilter = origin ? [origin] : undefined;
  let distanceMeters = null;
  let activeSeconds = null;
  try {
    const distance = await aggregateRecord({ recordType: 'Distance', timeRangeFilter, dataOriginFilter });
    distanceMeters = distance?.DISTANCE?.inMeters ?? null;
  } catch (error) {
    logger.warn('[Running] Health Connect distance aggregate failed', error);
  }
  try {
    const exercise = await aggregateRecord({ recordType: 'ExerciseSession', timeRangeFilter, dataOriginFilter });
    activeSeconds = exercise?.EXERCISE_DURATION_TOTAL?.inSeconds ?? null;
  } catch (error) {
    logger.warn('[Running] Health Connect duration aggregate failed', error);
  }
  return { distanceMeters, activeSeconds };
}

export async function readRecentRuns({ since = importWindowStart(), now = Date.now() } = {}) {
  if (!(await ensureInitialized())) return [];
  const startTime = (since instanceof Date ? since : new Date(since)).toISOString();
  const sessions = [];
  let pageToken;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await readRecords('ExerciseSession', {
      timeRangeFilter: { operator: 'after', startTime },
      ascendingOrder: false,
      pageSize: PAGE_SIZE,
      pageToken,
    });
    sessions.push(...(result?.records || []));
    pageToken = result?.pageToken;
    if (!pageToken) break;
  }

  const runs = [];
  for (const record of sessions) {
    if (!HEALTH_CONNECT_RUNNING_TYPES.includes(record.exerciseType)) continue;
    const totals = await aggregateForSession(record);
    runs.push(mapHealthConnectSession(record, totals, { now }));
  }
  return dedupeRuns(runs);
}

export function openHealthSettings() {
  openHealthConnectSettings();
  return true;
}
