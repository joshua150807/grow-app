import { TurboModuleRegistry } from 'react-native';
import { logger } from '../../../../lib/logger';

/**
 * Lädt eine Health-Bibliothek erst beim ersten Aufruf und nur, wenn ihr natives Modul im
 * Build steckt. Ältere Builds (gleiche App-Version, ohne die nativen Module) bekommen dieses
 * JS per OTA: Ein Import ganz oben würde dort beim App-Start abstürzen, weil beide
 * Bibliotheken `TurboModuleRegistry.getEnforcing` schon beim Laden aufrufen.
 *
 * @param {string} nativeModuleName Name des TurboModules, das die Bibliothek braucht
 * @param {() => any} requireLibrary z. B. `() => require('react-native-health-connect')`
 * @returns {() => any | null} Loader: Bibliothek oder null, wenn sie im Build fehlt
 */
export function createNativeLibraryLoader(nativeModuleName, requireLibrary, { registry = TurboModuleRegistry } = {}) {
  let cached;
  return function loadLibrary() {
    if (cached !== undefined) return cached;
    cached = null;
    try {
      if (!registry.get(nativeModuleName)) {
        logger.warn(`[Running] Native module ${nativeModuleName} missing in this build`);
        return cached;
      }
      cached = requireLibrary() ?? null;
    } catch (error) {
      logger.warn(`[Running] Loading ${nativeModuleName} failed`, error);
      cached = null;
    }
    return cached;
  };
}
