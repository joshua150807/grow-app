import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

// Nur Android. Fehlt das Modul (iOS, Web, alter Build), passiert einfach nichts.
const NativeLaunchIntent = Platform.OS === 'android'
  ? requireOptionalNativeModule('GrowLaunchIntent')
  : null;

export function getInitialAction() {
  try {
    return NativeLaunchIntent?.getInitialAction?.() ?? null;
  } catch {
    return null;
  }
}

export function addIntentListener(listener) {
  if (!NativeLaunchIntent?.addListener) return { remove() {} };
  return NativeLaunchIntent.addListener('onIntent', (event) => listener(event?.action ?? null));
}
