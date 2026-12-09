import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

import { logger } from '../../../lib/logger';
import { MediaUploadError, uploadImage } from './mediaUpload';
import { completeMediaUpload, createMediaUpload } from './postApi';

/** Same limits as the API (S11): posts 100 MB / 60 s, stories 50 MB / 30 s. */
export const MAX_VIDEO_BYTES = { post: 100 * 1024 * 1024, story: 50 * 1024 * 1024 };
export const MAX_VIDEO_SECONDS = { post: 60, story: 30 };
const POSTER_MAX_EDGE = 1080;

export function inferVideoType(asset) {
  const mime = typeof asset?.mimeType === 'string' ? asset.mimeType.toLowerCase() : '';
  if (mime === 'video/mp4' || mime === 'video/quicktime') return mime;
  const name = `${asset?.fileName ?? asset?.uri ?? ''}`.toLowerCase();
  if (/\.(mp4|m4v)$/.test(name)) return 'video/mp4';
  if (/\.mov$/.test(name)) return 'video/quicktime';
  // iOS hands out .mov, Android mostly .mp4; the API checks the real container anyway.
  if (asset?.type === 'video') return Platform.OS === 'ios' ? 'video/quicktime' : 'video/mp4';
  return null;
}

export function isVideoAsset(asset) {
  return asset?.type === 'video' || /^video\//.test(`${asset?.mimeType ?? ''}`);
}

/** expo-image-picker reports milliseconds; null when unknown (the API checks again). */
export function videoDurationSeconds(asset) {
  const ms = Number(asset?.duration);
  return Number.isFinite(ms) && ms > 0 ? ms / 1000 : null;
}

/** Client pre-check so people learn early; returns a German message or null. */
export function videoProblem(asset, purpose = 'post') {
  const seconds = videoDurationSeconds(asset);
  if (seconds !== null && seconds > MAX_VIDEO_SECONDS[purpose] + 0.5) {
    return `Videos dürfen höchstens ${MAX_VIDEO_SECONDS[purpose]} Sekunden lang sein.`;
  }
  const bytes = Number(asset?.fileSize);
  if (Number.isFinite(bytes) && bytes > MAX_VIDEO_BYTES[purpose]) {
    return `Das Video ist zu groß (max. ${Math.round(MAX_VIDEO_BYTES[purpose] / 1024 / 1024)} MB).`;
  }
  if (!inferVideoType(asset)) return 'Dieses Videoformat wird nicht unterstützt. Bitte wähle ein MP4- oder MOV-Video.';
  return null;
}

const hasNativeVideo = Platform.OS !== 'web' && Boolean(requireOptionalNativeModule('ExpoVideo'));
const hasNativeManipulator = Platform.OS !== 'web' && Boolean(requireOptionalNativeModule('ExpoImageManipulator'));

/**
 * Poster frame (first second) as a JPEG, made on the device: the server has no video decoder.
 * Returns { base64, contentType } or null when the build cannot do it (the video still uploads).
 */
export async function createPosterFrame(uri) {
  if (!hasNativeVideo || !hasNativeManipulator) return null;
  let player = null;
  try {
    const { createVideoPlayer } = require('expo-video');
    const { ImageManipulator, SaveFormat } = require('expo-image-manipulator');
    player = createVideoPlayer({ uri });
    player.muted = true;
    const [thumbnail] = await player.generateThumbnailsAsync([0.5], { maxWidth: POSTER_MAX_EDGE, maxHeight: POSTER_MAX_EDGE });
    if (!thumbnail) return null;
    const image = await ImageManipulator.manipulate(thumbnail).renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85, base64: true });
    return saved?.base64 ? { base64: saved.base64, contentType: 'image/jpeg' } : null;
  } catch (error) {
    logger.debug('Video-Vorschaubild konnte nicht erstellt werden:', error);
    return null;
  } finally {
    try { player?.release(); } catch { /* already released */ }
  }
}

const hasNativeFileUpload = Platform.OS !== 'web' && Boolean(requireOptionalNativeModule('ExponentFileSystem'));

/**
 * Streams the video file straight from disk with a native upload task. The old path read the whole
 * video (up to 50/100 MB) into a JS Blob and sent it through React Native's legacy networking/blob
 * modules; an Objective-C exception there crashed the app while posting (TestFlight 1.0.11 (52),
 * 08.12.). Returns null in builds without the module, which then keep the old path.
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
      async put(url, uri, headers) {
        const result = await legacy.uploadAsync(url, uri, {
          httpMethod: 'PUT',
          headers: headers ?? {},
          uploadType: legacy.FileSystemUploadType?.BINARY_CONTENT ?? 0,
          sessionType: legacy.FileSystemSessionType?.FOREGROUND ?? 1,
        });
        const status = Number(result?.status);
        return { ok: status >= 200 && status < 300, status };
      },
    };
  } catch (error) {
    logger.debug('Nativer Datei-Upload nicht verfügbar:', error);
    return null;
  }
}

async function readBody(uri) {
  const response = await fetch(uri);
  return response.blob();
}

/**
 * Uploads a video: poster image first (checked by the AI like any image), then the video straight
 * to storage, then confirm with the poster. Videos always wait for an admin before others see them.
 */
export async function uploadVideo(asset, {
  purpose = 'post',
  fetchImpl = (...args) => fetch(...args),
  read = readBody,
  makePoster = createPosterFrame,
  uploadPoster = (prepared) => uploadImage({ uri: 'poster' }, { purpose, prepare: async () => prepared }),
  api = { createMediaUpload, completeMediaUpload },
  onStep = () => undefined,
  fileUploader = createNativeFileUploader(),
} = {}) {
  if (!asset?.uri) throw new MediaUploadError('MEDIA_INVALID', 'Video fehlt.');
  const problem = videoProblem(asset, purpose);
  if (problem) throw new MediaUploadError(/Sekunden/.test(problem) ? 'MEDIA_VIDEO_TOO_LONG' : 'MEDIA_UNSUPPORTED', problem);
  const contentType = inferVideoType(asset);

  let posterId = null;
  onStep('poster');
  const poster = await makePoster(asset.uri);
  if (poster) {
    const posterUpload = await uploadPoster(poster);
    posterId = posterUpload.id;
  }

  onStep('video');
  let body;
  let size;
  try {
    if (fileUploader) {
      size = await fileUploader.size(asset.uri);
    } else {
      body = await read(asset.uri);
      size = Number(body?.size ?? body?.byteLength);
    }
  } catch {
    throw new MediaUploadError('MEDIA_INVALID', 'Das Video konnte nicht gelesen werden.');
  }
  if (!Number.isFinite(size) || size <= 0) throw new MediaUploadError('MEDIA_INVALID', 'Das Video ist leer.');
  if (size > MAX_VIDEO_BYTES[purpose]) {
    throw new MediaUploadError('MEDIA_TOO_LARGE', `Das Video ist zu groß (max. ${Math.round(MAX_VIDEO_BYTES[purpose] / 1024 / 1024)} MB).`);
  }

  const grant = await api.createMediaUpload({ purpose, contentType, byteSize: size });
  let response;
  try {
    response = fileUploader
      ? await fileUploader.put(grant.uploadUrl, asset.uri, grant.uploadHeaders)
      : await fetchImpl(grant.uploadUrl, { method: 'PUT', headers: grant.uploadHeaders, body });
  } catch {
    throw new MediaUploadError('MEDIA_UPLOAD_FAILED', 'Das Video konnte nicht hochgeladen werden. Bitte prüfe deine Verbindung.');
  }
  if (!response?.ok) {
    throw new MediaUploadError('MEDIA_UPLOAD_FAILED', 'Das Video konnte nicht hochgeladen werden. Bitte versuch es erneut.');
  }

  onStep('check');
  const upload = await api.completeMediaUpload(grant.upload.id, posterId ? { posterUploadId: posterId } : undefined);
  if (upload.moderationStatus === 'blocked') {
    throw new MediaUploadError('MEDIA_BLOCKED', 'Dieses Video verstößt gegen die Community-Regeln und kann nicht geteilt werden.');
  }
  return upload;
}

/** Image or video, whichever the picker returned. */
export function uploadMedia(asset, options = {}) {
  return isVideoAsset(asset) ? uploadVideo(asset, options) : uploadImage(asset, options);
}
