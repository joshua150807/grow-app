import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { getCurrentUserId } from '../../../services/authUser';
import {
  BACKFILL_STORAGE_PREFIX,
  buildBackfillRanges,
  localDateKey,
  shouldRunBackfill,
} from '../utils/stepBackfill';
import { upsertPastSteps } from './steps';

let backfillInFlight = null;

/**
 * Completes the last 7 finished days with pedometer values, at most once per day and user.
 * iOS only: Android's pedometer cannot be queried for past ranges, so missing days stay gaps ("Keine Daten").
 * The daily marker is only stored after a successful write, so a failed run is retried on the next start.
 */
export function runStepBackfillOnce(pedometer, now = new Date()) {
  if (Platform.OS !== 'ios' || typeof pedometer?.getStepCountAsync !== 'function') return Promise.resolve(0);
  if (!backfillInFlight) {
    backfillInFlight = backfill(pedometer, now).finally(() => {
      backfillInFlight = null;
    });
  }
  return backfillInFlight;
}

async function backfill(pedometer, now) {
  const userId = await getCurrentUserId();
  if (!userId) return 0;

  const storageKey = `${BACKFILL_STORAGE_PREFIX}${userId}`;
  const todayKey = localDateKey(now);
  const lastRunKey = await AsyncStorage.getItem(storageKey);
  if (!shouldRunBackfill(lastRunKey, todayKey)) return 0;

  const measured = [];
  for (const range of buildBackfillRanges(now)) {
    try {
      const result = await pedometer.getStepCountAsync(range.start, range.end);
      measured.push({ dateKey: range.dateKey, steps: Math.trunc(Number(result?.steps ?? 0)) });
    } catch {
      // A single unavailable day (e.g. older than the device keeps) is skipped, not treated as 0.
    }
  }

  const written = await upsertPastSteps(measured);
  await AsyncStorage.setItem(storageKey, todayKey);
  return written;
}
