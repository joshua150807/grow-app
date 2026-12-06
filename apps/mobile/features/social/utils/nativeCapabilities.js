/**
 * S17b-2: drawing and saving need native modules that only exist from the next native build on.
 * An OTA update can bring this JS to an older build, so the modules are loaded lazily: every one
 * of them throws while loading when its native part is missing (TurboModuleRegistry.getEnforcing
 * or requireNativeModule). A missing module simply hides the feature instead of crashing.
 */

const cache = new Map();

function load(name, loader) {
  if (!cache.has(name)) {
    let value = null;
    try {
      value = loader() ?? null;
    } catch {
      value = null;
    }
    cache.set(name, value);
  }
  return cache.get(name);
}

/* eslint-disable global-require */
export const loadSvg = () => load('svg', () => require('react-native-svg'));
export const loadViewShot = () => load('viewShot', () => require('react-native-view-shot'));
export const loadMediaLibrary = () => load('mediaLibrary', () => require('expo-media-library'));
export const loadFileSystem = () => load('fileSystem', () => require('expo-file-system'));
/* eslint-enable global-require */

export function canDraw() {
  const svg = loadSvg();
  return Boolean(svg?.Svg ?? svg?.default);
}

/** Photos need view-shot + media library, videos media library + file system (for downloads). */
export function canSave(kind = 'image') {
  if (!loadMediaLibrary()?.saveToLibraryAsync) return false;
  return kind === 'video' ? Boolean(loadFileSystem()?.File) : Boolean(loadViewShot()?.captureRef);
}

/** Tests only. */
export function resetNativeCapabilities() {
  cache.clear();
}
