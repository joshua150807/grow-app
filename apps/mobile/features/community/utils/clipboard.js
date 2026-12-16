import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/**
 * Copy to the clipboard via expo-clipboard. Builds without the native ExpoClipboard module
 * (TestFlight 1.0.11 (52) and older) also get this code by OTA update: there `canCopy()` is
 * false and the chat simply hides "Kopieren".
 */
export function canCopy(nativeLookup = requireOptionalNativeModule) {
  if (Platform.OS === 'web') return typeof navigator !== 'undefined' && Boolean(navigator.clipboard);
  try {
    return Boolean(nativeLookup('ExpoClipboard'));
  } catch {
    return false;
  }
}

export async function copyText(text) {
  if (!canCopy() || typeof text !== 'string') return false;
  try {
    // Loaded lazily so old builds never evaluate the module.
    const Clipboard = require('expo-clipboard');
    await Clipboard.setStringAsync(text);
    return true;
  } catch {
    return false;
  }
}
