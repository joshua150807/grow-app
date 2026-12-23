import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

// Nur iOS. Fehlt das Modul (Android, Web, alter Build), passiert einfach nichts.
const NativeAppBlock = Platform.OS === 'ios' ? requireOptionalNativeModule('GrowAppBlock') : null;

export function isAppBlockModuleAvailable() {
  return NativeAppBlock != null;
}

export function allowWebsites() {
  NativeAppBlock?.allowWebsites();
}
