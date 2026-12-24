import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

import { allowWebsites, isAppBlockModuleAvailable } from '../../../../modules/app-block';
import { logger } from '../../../../lib/logger';

/**
 * Deep Work kann alle Apps außer den vom Nutzer erlaubten sperren (Apple Screen Time, nur iOS).
 *
 * Die Sperre darf nie hängen bleiben, deshalb:
 * - Zuerst wird bei iOS der Zeitplan angemeldet, der sie auch bei geschlossener App aufhebt.
 *   Klappt das nicht, wird gar nicht gesperrt.
 * - Eine Pause hat kein Ende und hebt die Sperre auf.
 * - Beim Start und bei jeder Rückkehr in die App räumt releaseStaleAppBlock() Reste weg.
 *
 * Welche Apps erlaubt sind, kennt nur iOS. Grow sieht nur die Anzahl.
 */
export const ALLOWED_APPS_SELECTION_ID = 'grow-deep-work-allowed';

const ACTIVITY_NAME = 'grow-deep-work';
const PREFERENCES_KEY = '@deep_work_app_block_preferences';
const ACTIVE_BLOCK_KEY = '@deep_work_app_block_active';
const TRIGGERED_BY = 'grow-deep-work';
const AUTHORIZATION_APPROVED = 2;

// iOS lehnt Zeitpläne unter 15 Minuten ab. Kürzere Sessions bekommen einen längeren Plan,
// dessen Vorwarnung genau am Ende der Session kommt und die Sperre aufhebt.
const MIN_SCHEDULE_MS = 16 * 60 * 1000;
// Wird ein alter Plan ersetzt oder beendet, meldet iOS ebenfalls "Ende". Das darf eine
// gerade neu gestartete Sperre nicht aufheben.
const RELEASE_TOLERANCE_MS = 2000;

const GOLD = { red: 212, green: 175, blue: 55 };
const BLACK = { red: 5, green: 5, blue: 5 };
const WHITE = { red: 255, green: 255, blue: 255 };
const MUTED = { red: 190, green: 190, blue: 190 };

let operationQueue = Promise.resolve();

function enqueue(operation) {
  const result = operationQueue.then(operation);
  operationQueue = result.catch(() => {});
  return result;
}

function loadScreenTime() {
  if (Platform.OS !== 'ios' || !isAppBlockModuleAvailable()) return null;
  // Fehlt das native Modul (alter Build), würde schon der Import scheitern.
  if (!requireOptionalNativeModule('ReactNativeDeviceActivity')) return null;
  return require('react-native-device-activity');
}

async function readJson(key) {
  try {
    const raw = await AsyncStorage.getItem(key);
    const value = raw ? JSON.parse(raw) : null;
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

export function isAppBlockAvailable() {
  return loadScreenTime() != null;
}

export function isAppBlockAuthorized() {
  return loadScreenTime()?.getAuthorizationStatus() === AUTHORIZATION_APPROVED;
}

/** Zeigt beim ersten Mal den Apple-Dialog. Gibt zurück, ob der Zugriff erlaubt ist. */
export async function requestAppBlockAuthorization() {
  const screenTime = loadScreenTime();
  if (!screenTime) return false;
  if (isAppBlockAuthorized()) return true;
  try {
    await screenTime.requestAuthorization('individual');
    return (await screenTime.pollAuthorizationStatus()) === AUTHORIZATION_APPROVED;
  } catch (error) {
    logger.debug('[DeepWorkAppBlock] Zugriff nicht erlaubt:', error?.code ?? 'UNKNOWN');
    return false;
  }
}

export async function getAppBlockEnabled() {
  return (await readJson(PREFERENCES_KEY))?.enabled === true;
}

export async function setAppBlockEnabled(enabled) {
  await AsyncStorage.setItem(PREFERENCES_KEY, JSON.stringify({ enabled: enabled === true }));
}

/** Anzahl der erlaubten Apps, 0 ohne Auswahl. */
export function getAllowedAppCount() {
  const screenTime = loadScreenTime();
  if (!screenTime?.getFamilyActivitySelectionId(ALLOWED_APPS_SELECTION_ID)) return 0;
  const metadata = screenTime.activitySelectionMetadata({
    activitySelectionId: ALLOWED_APPS_SELECTION_ID,
  });
  return metadata?.applicationCount ?? 0;
}

function toDateComponents(timestamp) {
  const date = new Date(timestamp);
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hour: date.getHours(),
    minute: date.getMinutes(),
    second: date.getSeconds(),
  };
}

export function buildReleaseSchedule(now, endsAt) {
  const start = Math.floor(now / 1000) * 1000;
  const release = Math.ceil(endsAt / 1000) * 1000;
  const end = Math.max(release, start + MIN_SCHEDULE_MS);
  const warningSeconds = (end - release) / 1000;
  return {
    intervalStart: toDateComponents(start),
    intervalEnd: toDateComponents(end),
    repeats: false,
    ...(warningSeconds > 0
      ? { warningTime: { minute: Math.floor(warningSeconds / 60), second: warningSeconds % 60 } }
      : {}),
  };
}

function configureShield(screenTime) {
  screenTime.updateShield(
    {
      title: 'Bleib im Fokus',
      subtitle: 'Deine Deep-Work-Session läuft. Diese App ist bis zum Ende gesperrt.',
      primaryButtonLabel: 'Weiter fokussieren',
      iconSystemName: 'brain.head.profile',
      backgroundColor: BLACK,
      titleColor: WHITE,
      subtitleColor: MUTED,
      iconTint: GOLD,
      primaryButtonBackgroundColor: GOLD,
      primaryButtonLabelColor: BLACK,
    },
    { primary: { behavior: 'close' } },
    TRIGGERED_BY,
  );
}

function releaseNative(screenTime) {
  // Erst entsperren: Scheitert das Beenden des Zeitplans, sind die Apps trotzdem frei.
  screenTime.disableBlockAllMode(TRIGGERED_BY);
  screenTime.stopMonitoring([ACTIVITY_NAME]);
}

async function blockUntil(endsAt) {
  const screenTime = loadScreenTime();
  const now = Date.now();
  if (!screenTime || !isAppBlockAuthorized() || !(endsAt > now)) return false;

  try {
    await AsyncStorage.setItem(ACTIVE_BLOCK_KEY, JSON.stringify({ endsAt }));

    const release = [{
      type: 'disableBlockAllMode',
      neverTriggerBefore: new Date(endsAt - RELEASE_TOLERANCE_MS),
    }];
    for (const callbackName of ['intervalWillEndWarning', 'intervalDidEnd']) {
      screenTime.configureActions({ activityName: ACTIVITY_NAME, callbackName, actions: release });
    }
    await screenTime.startMonitoring(ACTIVITY_NAME, buildReleaseSchedule(now, endsAt), []);

    configureShield(screenTime);
    screenTime.clearWhitelist();
    if (screenTime.getFamilyActivitySelectionId(ALLOWED_APPS_SELECTION_ID)) {
      screenTime.addSelectionToWhitelistAndUpdateBlock(
        { activitySelectionId: ALLOWED_APPS_SELECTION_ID },
        TRIGGERED_BY,
      );
    }
    screenTime.enableBlockAllMode(TRIGGERED_BY);
    allowWebsites();
    return true;
  } catch (error) {
    logger.debug('[DeepWorkAppBlock] Sperre fehlgeschlagen:', error?.code ?? 'UNKNOWN');
    try {
      releaseNative(screenTime);
    } catch {
      // Nichts gesperrt oder kein Zugriff mehr.
    }
    await AsyncStorage.removeItem(ACTIVE_BLOCK_KEY).catch(() => {});
    return false;
  }
}

/**
 * Sperrt bis `endsAt` (ms), wenn der Nutzer die Sperre eingeschaltet hat. Auch das Lesen der
 * Einstellung läuft in der Warteschlange, damit ein schnelles Beenden nie vor dem Start landet.
 * @returns {Promise<'off' | 'blocked' | 'failed'>}
 */
export function startAppBlock(endsAt) {
  return enqueue(async () => {
    if (!isAppBlockAvailable() || !(await getAppBlockEnabled())) return 'off';
    return (await blockUntil(endsAt)) ? 'blocked' : 'failed';
  });
}

async function release(nextRecord) {
  const screenTime = loadScreenTime();
  if (!screenTime) return;
  try {
    releaseNative(screenTime);
  } finally {
    if (nextRecord) await AsyncStorage.setItem(ACTIVE_BLOCK_KEY, JSON.stringify(nextRecord));
    else await AsyncStorage.removeItem(ACTIVE_BLOCK_KEY);
  }
}

/** Hebt die Sperre auf. Ohne aktive Sperre passiert nichts. */
export function stopAppBlock() {
  return enqueue(async () => {
    if (await readJson(ACTIVE_BLOCK_KEY)) await release(null);
  });
}

/** Pause: Apps frei, aber die Session merkt sich, dass sie gesperrt hatte. */
export function pauseAppBlock() {
  return enqueue(async () => {
    if (await readJson(ACTIVE_BLOCK_KEY)) await release({ paused: true });
  });
}

/** Weiter nach der Pause: sperrt nur, wenn die Session vorher gesperrt hatte. */
export function resumeAppBlock(endsAt) {
  return enqueue(async () => {
    const record = await readJson(ACTIVE_BLOCK_KEY);
    return record?.paused ? blockUntil(endsAt) : false;
  });
}

export async function isAppBlockActive() {
  const record = await readJson(ACTIVE_BLOCK_KEY);
  return Number(record?.endsAt) > Date.now();
}

/** Räumt auf, falls eine Sperre länger besteht als ihre Session. */
export function releaseStaleAppBlock() {
  return enqueue(async () => {
    const screenTime = loadScreenTime();
    if (!screenTime) return;
    const record = await readJson(ACTIVE_BLOCK_KEY);
    if (Number(record?.endsAt) > Date.now()) return;
    if (record?.endsAt || screenTime.isShieldActive()) {
      await release(record?.paused ? record : null);
    }
  });
}
