import { completeMediaUpload, createMediaUpload } from '../../social/services/postApi';
import { MediaUploadError } from '../../social/services/mediaUpload';
import { createNativeFileUploader } from '../../social/services/nativeFileUpload';

/** Same cap as the server (10 minutes at about 48 kbit/s is under 4 MB). */
export const MAX_VOICE_BYTES = 10 * 1024 * 1024;
const CONTENT_TYPE = 'audio/mp4';

/**
 * B5: uploads one recording (M4A/AAC from the recorder): grant → PUT straight to storage →
 * confirm (the server checks the file, reads the length and strips metadata). Resolves with the
 * confirmed upload.
 */
export async function uploadVoiceRecording(uri, {
  fetchImpl = (...args) => fetch(...args),
  fileUploader = createNativeFileUploader(),
  api = { createMediaUpload, completeMediaUpload },
} = {}) {
  if (typeof uri !== 'string' || !uri) throw new MediaUploadError('MEDIA_INVALID', 'Die Aufnahme fehlt.');
  const useFile = Boolean(fileUploader && /^file:/.test(uri));
  let body = null;
  let byteSize;
  if (useFile) {
    try {
      byteSize = await fileUploader.size(uri);
    } catch {
      byteSize = NaN;
    }
  } else {
    try {
      const response = await fetchImpl(uri);
      body = await response.blob();
      byteSize = body.size;
    } catch {
      byteSize = NaN;
    }
  }
  if (!Number.isFinite(byteSize) || byteSize <= 0) throw new MediaUploadError('MEDIA_INVALID', 'Die Aufnahme konnte nicht gelesen werden.');
  if (byteSize > MAX_VOICE_BYTES) throw new MediaUploadError('MEDIA_TOO_LARGE', 'Die Aufnahme ist zu groß.');

  const grant = await api.createMediaUpload({ purpose: 'chat', contentType: CONTENT_TYPE, byteSize });
  let response;
  try {
    response = useFile
      ? await fileUploader.put(grant.uploadUrl, uri, grant.uploadHeaders)
      : await fetchImpl(grant.uploadUrl, { method: 'PUT', headers: grant.uploadHeaders, body });
  } catch {
    throw new MediaUploadError('MEDIA_UPLOAD_FAILED', 'Die Sprachnachricht konnte nicht hochgeladen werden. Bitte prüfe deine Verbindung.');
  }
  if (!response?.ok) {
    throw new MediaUploadError('MEDIA_UPLOAD_FAILED', 'Die Sprachnachricht konnte nicht hochgeladen werden. Bitte versuch es erneut.');
  }
  return api.completeMediaUpload(grant.upload.id);
}
