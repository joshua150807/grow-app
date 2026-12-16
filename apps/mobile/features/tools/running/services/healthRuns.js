// Fallback für Plattformen ohne Health-Anbindung (Web). iOS und Android nutzen
// healthRuns.ios.js bzw. healthRuns.android.js, Metro wählt die Datei automatisch.

export const HEALTH_PROVIDER = null;
export const HEALTH_PROVIDER_LABEL = null;

export async function getHealthAvailability() {
  return 'unavailable';
}

export async function requestHealthAccess() {
  return false;
}

export async function hasHealthAccess() {
  return false;
}

export async function readRecentRuns() {
  return [];
}

export function openHealthSettings() {
  return false;
}
