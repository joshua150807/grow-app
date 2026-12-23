import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

import { logger } from '../../../lib/logger';

const hasNativeFileUpload = Platform.OS !== 'web' && Boolean(requireOptionalNativeModule('ExponentFileSystem'));

/**
 * Streams a media file straight from disk with a native upload task. The old path held the whole
 * file in JS memory (images as base64, videos up to 50/100 MB) and sent it through React Native's
 * legacy networking/blob modules; an Objective-C exception there crashed the app while posting
 * photo and video stories (TestFlight 1.0.11 (52), 08.12.). Returns null in builds without the
 * module, which then keep the old path.
 */
export function createNativeFileUploader() {
  if (!hasNativeFileUpload) return null;
  try {
    const legacy = require('expo-file-system/legacy');
    if (typeof legacy?.uploadAsync !== 'function' || typeof legacy?.getInfoAsync !== 'function') return null;
    return {
      async size(uri) {
        const info = await legacy.getInfoAsync(uri);
        return info?.exists ? Number(info.size) : NaN;
      },
      /** onProgress(fraction 0..1) is optional (creator videos show a progress bar). */
      async put(url, uri, headers, onProgress) {
        const options = {
          httpMethod: 'PUT',
          headers: headers ?? {},
          uploadType: legacy.FileSystemUploadType?.BINARY_CONTENT ?? 0,
          sessionType: legacy.FileSystemSessionType?.FOREGROUND ?? 1,
        };
        const result = typeof onProgress === 'function' && typeof legacy.createUploadTask === 'function'
          ? await legacy.createUploadTask(url, uri, options, (event) => {
            const total = Number(event?.totalBytesExpectedToSend);
            const sent = Number(event?.totalBytesSent);
            if (total > 0 && Number.isFinite(sent)) onProgress(Math.min(1, Math.max(0, sent / total)));
          }).uploadAsync()
          : await legacy.uploadAsync(url, uri, options);
        const status = Number(result?.status);
        return { ok: status >= 200 && status < 300, status };
      },
    };
  } catch (error) {
    logger.debug('Nativer Datei-Upload nicht verfügbar:', error);
    return null;
  }
}
