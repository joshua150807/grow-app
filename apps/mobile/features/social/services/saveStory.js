import { Platform } from 'react-native';

import { loadFileSystem, loadMediaLibrary, loadViewShot } from '../utils/nativeCapabilities';

/** S17b-2: save your own story to the device's photos, without a watermark. */
export class SaveUnavailableError extends Error {
  constructor() {
    super('Speichern geht erst mit der nächsten App-Version.');
    this.code = 'SAVE_UNAVAILABLE';
  }
}

export class SavePermissionError extends Error {
  constructor() {
    super('Bitte erlaube Grow in den Einstellungen, Fotos zu sichern.');
    this.code = 'SAVE_PERMISSION';
  }
}

/**
 * Android 13+ saves into the shared gallery without any permission (no photo read access is
 * requested at all, see app.json). Older Android and iOS ask for "add photos" only.
 */
export async function ensureSavePermission(mediaLibrary, platform = Platform) {
  if (platform.OS === 'android' && Number(platform.Version) >= 33) return;
  const result = await mediaLibrary.requestPermissionsAsync(true);
  if (!result?.granted) throw new SavePermissionError();
}

/** Photo story: the story box (media + layers) as JPG. */
export async function savePhotoFromView(viewRef) {
  const viewShot = loadViewShot();
  const mediaLibrary = loadMediaLibrary();
  if (!viewShot?.captureRef || !mediaLibrary?.saveToLibraryAsync) throw new SaveUnavailableError();
  await ensureSavePermission(mediaLibrary);
  const uri = await viewShot.captureRef(viewRef, { format: 'jpg', quality: 0.92, result: 'tmpfile' });
  await mediaLibrary.saveToLibraryAsync(uri);
}

/** Video story: the original video only (decision 06.12.2026: no layers burnt in). */
export async function saveVideo(source, { storyId = null } = {}) {
  const mediaLibrary = loadMediaLibrary();
  if (!mediaLibrary?.saveToLibraryAsync || !source) throw new SaveUnavailableError();
  await ensureSavePermission(mediaLibrary);
  let localUri = source;
  if (/^https?:\/\//.test(source)) {
    const fileSystem = loadFileSystem();
    if (!fileSystem?.File || !fileSystem?.Paths) throw new SaveUnavailableError();
    const target = new fileSystem.File(fileSystem.Paths.cache, `grow-story-${storyId ?? Date.now()}.mp4`);
    const file = await fileSystem.File.downloadFileAsync(source, target, { idempotent: true });
    localUri = file.uri;
  }
  await mediaLibrary.saveToLibraryAsync(localUri);
}
