import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { decode } from 'base64-arraybuffer';

import { logger } from '../../../lib/logger';
import { completeMediaUpload, createMediaUpload } from './postApi';
import { createNativeFileUploader } from './nativeFileUpload';

/** Scope: the app shrinks images to a 1440 px long edge before upload; the API re-encodes them again. */
export const POST_IMAGE_MAX_EDGE = 1440;
export const POST_IMAGE_QUALITY = 0.85;
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export class MediaUploadError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'MediaUploadError';
    this.code = code;
  }
}

// Optional like in the feedback form: builds without the native module still upload the picker image.
const hasNativeManipulator = Platform.OS !== 'web' && Boolean(requireOptionalNativeModule('ExpoImageManipulator'));
let manipulatorModule = null;
/** S22d: also used by the post editor for cropping. Null when the native module is missing. */
export function getManipulator() {
  if (!hasNativeManipulator) return null;
  if (!manipulatorModule) {
    try {
      manipulatorModule = require('expo-image-manipulator');
    } catch (error) {
      logger.debug('expo-image-manipulator konnte nicht geladen werden:', error);
      return null;
    }
  }
  return manipulatorModule;
}

/** The picker only has to deliver base64 when no manipulator can re-encode the file. */
export function pickerNeedsBase64() {
  return !hasNativeManipulator;
}

export function resizeActionFor(width, height, maxEdge = POST_IMAGE_MAX_EDGE) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || Math.max(w, h) <= maxEdge) return [];
  return w >= h ? [{ resize: { width: maxEdge } }] : [{ resize: { height: maxEdge } }];
}

export function inferImageType(asset) {
  const mime = typeof asset?.mimeType === 'string' ? asset.mimeType.toLowerCase() : '';
  if (ALLOWED_TYPES.has(mime)) return mime;
  if (mime === 'image/jpg') return 'image/jpeg';
  const name = `${asset?.fileName ?? asset?.uri ?? ''}`.toLowerCase();
  if (/\.jpe?g$/.test(name)) return 'image/jpeg';
  if (/\.png$/.test(name)) return 'image/png';
  if (/\.webp$/.test(name)) return 'image/webp';
  return null;
}

/**
 * Returns { base64, contentType, uri } ready for upload: resized JPEG when possible, else the
 * picker file. With asFile the resized JPEG is only written to disk (uri, no base64), for the
 * native file upload.
 */
export async function prepareImage(asset, manipulator = getManipulator(), { asFile = false } = {}) {
  if (!asset?.uri) throw new MediaUploadError('MEDIA_INVALID', 'Bild fehlt.');
  if (manipulator) {
    try {
      const result = await manipulator.manipulateAsync(asset.uri, resizeActionFor(asset.width, asset.height), {
        compress: POST_IMAGE_QUALITY,
        format: manipulator.SaveFormat.JPEG,
        base64: !asFile,
      });
      if (asFile && result?.uri) return { base64: null, contentType: 'image/jpeg', uri: result.uri };
      if (result?.base64) return { base64: result.base64, contentType: 'image/jpeg', uri: result.uri ?? null };
    } catch (error) {
      logger.debug('Beitragsbild konnte nicht verkleinert werden:', error);
    }
  }
  const contentType = inferImageType(asset);
  if (!asset.base64 || !contentType) {
    throw new MediaUploadError('MEDIA_UNSUPPORTED', 'Dieses Bildformat wird nicht unterstützt. Bitte wähle ein JPG- oder PNG-Bild.');
  }
  return { base64: asset.base64, contentType };
}

/**
 * Uploads one image: grant → PUT straight to storage → confirm (size, type and AI check on the
 * server). Resolves with the confirmed upload; rejects with MediaUploadError or an ApiError.
 */
export async function uploadImage(asset, {
  purpose = 'post',
  fetchImpl = (...args) => fetch(...args),
  fileUploader = createNativeFileUploader(),
  prepare = (value) => prepareImage(value, undefined, { asFile: Boolean(fileUploader) }),
  api = { createMediaUpload, completeMediaUpload },
} = {}) {
  const prepared = await prepare(asset);
  const { contentType } = prepared;
  // Native path (TestFlight 1.0.11 (52) crashed in React Native's legacy networking module while
  // posting): the JPEG file goes up straight from disk instead of as a JS ArrayBuffer.
  const useFile = Boolean(fileUploader && prepared?.uri && /^file:/.test(prepared.uri));
  let body = null;
  let byteSize;
  if (useFile) {
    try {
      byteSize = await fileUploader.size(prepared.uri);
    } catch {
      byteSize = NaN;
    }
    if (!Number.isFinite(byteSize)) throw new MediaUploadError('MEDIA_INVALID', 'Das Bild konnte nicht gelesen werden.');
  } else {
    if (!prepared?.base64) throw new MediaUploadError('MEDIA_INVALID', 'Das Bild konnte nicht gelesen werden.');
    body = decode(prepared.base64);
    byteSize = body.byteLength;
  }
  if (byteSize <= 0) throw new MediaUploadError('MEDIA_INVALID', 'Das Bild ist leer.');
  if (byteSize > MAX_UPLOAD_BYTES) throw new MediaUploadError('MEDIA_TOO_LARGE', 'Das Bild ist zu groß (max. 15 MB).');

  const grant = await api.createMediaUpload({ purpose, contentType, byteSize });
  let response;
  try {
    response = useFile
      ? await fileUploader.put(grant.uploadUrl, prepared.uri, grant.uploadHeaders)
      : await fetchImpl(grant.uploadUrl, { method: 'PUT', headers: grant.uploadHeaders, body });
  } catch {
    throw new MediaUploadError('MEDIA_UPLOAD_FAILED', 'Das Bild konnte nicht hochgeladen werden. Bitte prüfe deine Verbindung.');
  }
  if (!response?.ok) {
    throw new MediaUploadError('MEDIA_UPLOAD_FAILED', 'Das Bild konnte nicht hochgeladen werden. Bitte versuch es erneut.');
  }

  const upload = await api.completeMediaUpload(grant.upload.id);
  if (upload.moderationStatus === 'blocked') {
    throw new MediaUploadError('MEDIA_BLOCKED', 'Dieses Bild verstößt gegen die Community-Regeln und kann nicht geteilt werden.');
  }
  return upload;
}
