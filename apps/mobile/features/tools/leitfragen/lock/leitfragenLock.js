import { AppState, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

// Face ID / Touch ID / Gerätecode für die Leitfragen.
// Das native Modul gibt es erst ab dem Build mit expo-local-authentication. Ältere Builds
// bekommen den JS-Code per EAS Update: dann bleibt die Sperre einfach aus, statt zu crashen.
const hasNativeModule = Platform.OS !== 'web'
  && Boolean(requireOptionalNativeModule('ExpoLocalAuthentication'));
const LocalAuthentication = hasNativeModule ? require('expo-local-authentication') : null;

// Kurzer App-Wechsel (z. B. Text kopieren) sperrt nicht sofort wieder.
const RELOCK_AFTER_BACKGROUND_MS = 60 * 1000;

// Ohne natives Modul (alter Build) gibt es keine Sperre.
let unlocked = !hasNativeModule;
let backgroundSince = null;
const listeners = new Set();

function setUnlocked(value) {
  if (unlocked === value) return;
  unlocked = value;
  listeners.forEach(listener => listener(unlocked));
}

AppState.addEventListener('change', (nextState) => {
  if (nextState === 'background') {
    backgroundSince = Date.now();
    return;
  }

  if (nextState === 'active' && backgroundSince !== null) {
    const away = Date.now() - backgroundSince;
    backgroundSince = null;
    if (away > RELOCK_AFTER_BACKGROUND_MS) setUnlocked(false);
  }
});

export function isLeitfragenUnlocked() {
  return unlocked;
}

export function subscribeLeitfragenLock(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// true, wenn das Gerät überhaupt gesperrt werden kann (Face ID, Touch ID oder Gerätecode).
export async function canLockLeitfragen() {
  if (!LocalAuthentication) return false;

  try {
    const level = await LocalAuthentication.getEnrolledLevelAsync();
    return level !== LocalAuthentication.SecurityLevel.NONE;
  } catch {
    return false;
  }
}

let pendingUnlock = null;

// Ergebnis: 'unlocked' | 'cancelled' | 'failed' | 'unavailable'
// Mehrere gesperrte Screens im Stack teilen sich einen einzigen Face-ID-Dialog.
export function unlockLeitfragen() {
  if (unlocked) return Promise.resolve('unlocked');
  if (!pendingUnlock) {
    pendingUnlock = authenticate().finally(() => {
      pendingUnlock = null;
    });
  }
  return pendingUnlock;
}

async function authenticate() {
  if (!(await canLockLeitfragen())) {
    setUnlocked(true);
    return 'unavailable';
  }

  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Leitfragen entsperren',
      cancelLabel: 'Abbrechen',
      fallbackLabel: 'Code eingeben',
      // Ohne Face ID / Touch ID (oder nach Fehlversuchen) geht der Gerätecode.
      disableDeviceFallback: false,
    });

    if (result.success) {
      setUnlocked(true);
      return 'unlocked';
    }

    const cancelled = ['user_cancel', 'system_cancel', 'app_cancel'].includes(result.error);
    return cancelled ? 'cancelled' : 'failed';
  } catch {
    return 'failed';
  }
}
