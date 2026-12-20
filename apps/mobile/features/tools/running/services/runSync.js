import * as health from './healthRuns';
import { importRuns } from './runsApi';
import { preferTrackerAppRuns } from './runImportMapper';
import { loadTrackerAppId } from './runPreferences';

/**
 * Liest die Läufe der letzten Tage aus Apple Health / Health Connect und lädt sie hoch.
 * Fehler werden mit einem `code` versehen, damit die UI passende Texte zeigen kann.
 * @returns {{ found: number, received: number, created: number, updated: number, unchanged: number }}
 */
export async function syncRunsFromHealth({
  healthModule = health,
  importFn = importRuns,
  since,
  loadTrackerApp = loadTrackerAppId,
} = {}) {
  const availability = await healthModule.getHealthAvailability();
  if (availability !== 'available') {
    const error = new Error('Health data is not available on this device.');
    error.code = {
      update_required: 'HEALTH_UPDATE_REQUIRED',
      app_update_required: 'HEALTH_APP_UPDATE_REQUIRED',
    }[availability] ?? 'HEALTH_UNAVAILABLE';
    throw error;
  }

  const trackerAppId = await loadTrackerApp();
  const runs = preferTrackerAppRuns(await healthModule.readRecentRuns(since ? { since } : undefined), trackerAppId);
  if (runs.length === 0) {
    return { found: 0, received: 0, created: 0, updated: 0, unchanged: 0 };
  }
  const totals = await importFn(runs);
  return { found: runs.length, ...totals };
}
