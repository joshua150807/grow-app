/**
 * S17b-2 / S17a: drawing, saving and the story camera need native modules that only exist from the next native build on.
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
// SDK 56 moved saveToLibraryAsync/requestPermissionsAsync(writeOnly) to the legacy entry; the root
// import now only offers the object API and throws for the old functions.
export const loadMediaLibrary = () => load('mediaLibrary', () => require('expo-media-library/legacy'));
export const loadFileSystem = () => load('fileSystem', () => require('expo-file-system'));
export const loadCamera = () => load('camera', () => require('expo-camera'));
export const loadLocation = () => load('location', () => require('expo-location'));
export const loadSkia = () => load('skia', () => require('@shopify/react-native-skia'));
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

/** S17a: the full-screen story camera (expo-camera). Without it the old picker screen is used. */
export function canUseCamera() {
  const camera = loadCamera();
  return Boolean(camera?.CameraView && camera?.requestCameraPermissionsAsync);
}

/** S22b: place suggestions from the current position (expo-location). Without it: typing only. */
export function canLocate() {
  const location = loadLocation();
  return Boolean(location?.requestForegroundPermissionsAsync && location?.reverseGeocodeAsync);
}

/**
 * S22d: post filters and adjustments render with Skia and are written to a file with expo-file-system.
 * Without them (older build) the post editor offers cropping only.
 */
export function canFilter() {
  const skia = loadSkia();
  return Boolean(skia?.Skia?.ColorFilter?.MakeMatrix && skia?.Canvas && loadFileSystem()?.File);
}

/** Tests only. */
export function resetNativeCapabilities() {
  cache.clear();
}
