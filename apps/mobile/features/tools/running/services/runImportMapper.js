// Wandelt Läufe aus Apple Health / Health Connect in das Format von POST /v1/runs/import.
// Reine Funktionen ohne native Abhängigkeiten, damit sie in Node getestet werden können.

export const RUN_IMPORT_LOOKBACK_DAYS = 30;
export const RUN_IMPORT_BATCH_SIZE = 100;
const MAX_DURATION_SECONDS = 48 * 60 * 60;
const MAX_DISTANCE_METERS = 1_000_000;
const MAX_EXTERNAL_ID_LENGTH = 200;

// Health Connect: ExerciseType.RUNNING / RUNNING_TREADMILL
export const HEALTH_CONNECT_RUNNING_TYPES = [56, 57];

const KNOWN_ANDROID_APPS = {
  'com.strava': 'Strava',
  'com.garmin.android.apps.connectmobile': 'Garmin Connect',
  'com.nike.plusgps': 'Nike Run Club',
  'com.google.android.apps.fitness': 'Google Fit',
  'com.sec.android.app.shealth': 'Samsung Health',
  'com.fitbit.FitbitMobile': 'Fitbit',
  'com.polar.polarflow': 'Polar Flow',
  'com.suunto.android': 'Suunto',
  'com.adidas.app': 'adidas Running',
  'com.runtastic.android': 'adidas Running',
  'com.google.android.apps.healthdata': 'Health Connect',
};

function toIso(value) {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  const time = date.getTime();
  return Number.isFinite(time) ? date.toISOString() : null;
}

function cleanText(value, maxLength) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

export function lengthToMeters(quantity) {
  if (!quantity || typeof quantity.quantity !== 'number' || !Number.isFinite(quantity.quantity)) {
    return null;
  }
  const value = quantity.quantity;
  // HealthKit's workout proxy reports totalDistance as unit "meters"; samples use "m".
  switch (String(quantity.unit || '').trim().toLowerCase()) {
    case 'm':
    case 'meter':
    case 'meters':
    case 'metre':
    case 'metres':
      return value;
    case 'km':
    case 'kilometer':
    case 'kilometers':
      return value * 1000;
    case 'mi':
    case 'mile':
    case 'miles':
      return value * 1609.344;
    case 'yd':
    case 'yard':
    case 'yards':
      return value * 0.9144;
    case 'ft':
    case 'foot':
    case 'feet':
      return value * 0.3048;
    default:
      return null;
  }
}

export function durationToSeconds(quantity) {
  if (typeof quantity === 'number') return Number.isFinite(quantity) ? quantity : null;
  if (!quantity || typeof quantity.quantity !== 'number' || !Number.isFinite(quantity.quantity)) {
    return null;
  }
  const value = quantity.quantity;
  switch (String(quantity.unit || '').toLowerCase()) {
    case 's':
      return value;
    case 'min':
      return value * 60;
    case 'hr':
    case 'h':
      return value * 3600;
    case 'ms':
      return value / 1000;
    default:
      return null;
  }
}

/**
 * Prüft einen fertig gemappten Lauf gegen die Backend-Regeln, damit ein einzelner
 * kaputter Datensatz nicht den ganzen Batch mit 400 scheitern lässt.
 */
export function finalizeRun(run, { now = Date.now() } = {}) {
  if (!run) return null;
  const startedAt = toIso(run.started_at);
  const endedAt = toIso(run.ended_at);
  if (!startedAt || !endedAt) return null;
  const startMs = Date.parse(startedAt);
  const endMs = Date.parse(endedAt);
  if (endMs <= startMs || endMs > now) return null;

  const elapsedSeconds = Math.floor((endMs - startMs) / 1000);
  let duration = Math.round(Number(run.duration_seconds));
  if (!Number.isFinite(duration) || duration <= 0) duration = elapsedSeconds;
  duration = Math.min(duration, elapsedSeconds);
  if (duration <= 0 || duration > MAX_DURATION_SECONDS) return null;

  let distance = run.distance_meters;
  if (typeof distance !== 'number' || !Number.isFinite(distance) || distance <= 0) {
    distance = null;
  } else if (distance > MAX_DISTANCE_METERS) {
    return null;
  } else {
    distance = Math.round(distance * 10) / 10;
  }

  const externalId = cleanText(run.external_id, MAX_EXTERNAL_ID_LENGTH);
  if (!externalId) return null;

  return {
    source: run.source,
    external_id: externalId,
    source_app_name: cleanText(run.source_app_name, 120),
    source_app_id: cleanText(run.source_app_id, 200),
    started_at: startedAt,
    ended_at: endedAt,
    duration_seconds: duration,
    distance_meters: distance,
  };
}

/** HealthKit-Workout (WorkoutProxy oder toJSON()-Objekt) → Import-Payload. */
export function mapHealthKitWorkout(workout, options) {
  if (!workout) return null;
  const source = workout.sourceRevision?.source;
  return finalizeRun({
    source: 'apple_health',
    external_id: workout.uuid,
    source_app_name: source?.name,
    source_app_id: source?.bundleIdentifier,
    started_at: workout.startDate,
    ended_at: workout.endDate,
    duration_seconds: durationToSeconds(workout.duration),
    distance_meters: lengthToMeters(workout.totalDistance),
  }, options);
}

// How a tracker app shows up as the source of a Health record (bundle id / package / name).
const TRACKER_SOURCE_PATTERNS = {
  strava: /strava/i,
  garmin: /garmin/i,
  nike: /nike|plusgps/i,
};

export function isRunFromTrackerApp(run, trackerAppId) {
  const pattern = TRACKER_SOURCE_PATTERNS[trackerAppId];
  if (!pattern || !run) return false;
  return pattern.test(run.source_app_id || '') || pattern.test(run.source_app_name || '');
}

function overlaps(a, b) {
  return Date.parse(a.started_at) < Date.parse(b.ended_at) && Date.parse(b.started_at) < Date.parse(a.ended_at);
}

function runScore(run, trackerAppId) {
  // Chosen app first, then a record that has a distance.
  return (isRunFromTrackerApp(run, trackerAppId) ? 2 : 0) + (run.distance_meters ? 1 : 0);
}

/**
 * One run is often recorded twice (e.g. the watch's own workout and Strava's). Of runs that
 * overlap in time only one is kept: the one from the app chosen in Grow, else one with a
 * distance. Runs that do not overlap stay as they are.
 */
export function preferTrackerAppRuns(runs, trackerAppId) {
  const kept = [];
  const sorted = [...runs].filter(Boolean).sort((a, b) => runScore(b, trackerAppId) - runScore(a, trackerAppId));
  for (const run of sorted) {
    if (!kept.some((other) => overlaps(run, other))) kept.push(run);
  }
  return kept.sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
}

export function androidAppName(packageName) {
  if (typeof packageName !== 'string') return null;
  return KNOWN_ANDROID_APPS[packageName] || null;
}

/** Health-Connect-ExerciseSession plus aggregierte Werte → Import-Payload. */
export function mapHealthConnectSession(record, { distanceMeters = null, activeSeconds = null } = {}, options) {
  if (!record || !HEALTH_CONNECT_RUNNING_TYPES.includes(record.exerciseType)) return null;
  const origin = record.metadata?.dataOrigin;
  return finalizeRun({
    source: 'health_connect',
    external_id: record.metadata?.id,
    source_app_name: androidAppName(origin),
    source_app_id: origin,
    started_at: record.startTime,
    ended_at: record.endTime,
    duration_seconds: activeSeconds,
    distance_meters: distanceMeters,
  }, options);
}

export function dedupeRuns(runs) {
  const seen = new Set();
  return runs.filter((run) => {
    if (!run) return false;
    const key = `${run.source}:${run.external_id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function chunk(items, size = RUN_IMPORT_BATCH_SIZE) {
  const result = [];
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }
  return result;
}

export function importWindowStart(now = Date.now(), days = RUN_IMPORT_LOOKBACK_DAYS) {
  return new Date(now - days * 24 * 60 * 60 * 1000);
}
