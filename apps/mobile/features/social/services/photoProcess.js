import { logger } from '../../../lib/logger';
import { canFilter, loadFileSystem, loadSkia } from '../utils/nativeCapabilities';
import { cropRect, editMatrix, hasColorEdit, needsProcessing, outputSize } from '../utils/photoEdit';
import { getManipulator, MediaUploadError, POST_IMAGE_MAX_EDGE } from './mediaUpload';

/**
 * S22d: renders an edited post photo. Crop + resize run in expo-image-manipulator, which also bakes
 * the EXIF orientation into the pixels; the colour look is then drawn with Skia on that upright copy
 * and written to the cache as JPEG. The result is a plain picker-like asset, so the normal upload
 * path (resize/re-encode + AI check on the server) stays exactly the same.
 */

export const PREVIEW_MAX_EDGE = 1080;
const RENDER_QUALITY = 0.95;
let counter = 0;

function resizeTo(width, height, maxEdge) {
  if (Math.max(width, height) <= maxEdge) return [];
  return width >= height ? [{ resize: { width: maxEdge } }] : [{ resize: { height: maxEdge } }];
}

function toAsset(result, original) {
  return {
    uri: result.uri,
    width: result.width,
    height: result.height,
    mimeType: 'image/jpeg',
    fileName: `grow-post-${Date.now()}.jpg`,
    type: 'image',
    sourceKey: original?.assetId || original?.uri,
  };
}

/**
 * A small upright copy for the live preview (Skia does not read EXIF orientation reliably). Without the
 * manipulator the original is used.
 */
export async function makePreview(asset, manipulator = getManipulator()) {
  if (!manipulator || !asset?.uri) return asset;
  try {
    const result = await manipulator.manipulateAsync(
      asset.uri,
      resizeTo(asset.width, asset.height, PREVIEW_MAX_EDGE),
      { compress: 0.9, format: manipulator.SaveFormat.JPEG },
    );
    return { ...asset, uri: result.uri, width: result.width, height: result.height, previewOf: asset.uri };
  } catch (error) {
    logger.debug('Vorschau konnte nicht erstellt werden:', error);
    return asset;
  }
}

async function cropAndResize(asset, aspect, edit, manipulator) {
  const options = { compress: RENDER_QUALITY, format: manipulator.SaveFormat.JPEG };
  const run = (image) => {
    const crop = cropRect(image, aspect, edit);
    const size = outputSize(crop, POST_IMAGE_MAX_EDGE);
    const actions = [{ crop }];
    if (size.width !== crop.width) actions.push({ resize: { width: size.width, height: size.height } });
    return manipulator.manipulateAsync(image.uri, actions, options);
  };
  try {
    return await run(asset);
  } catch (error) {
    // The picker's size can differ from the decoded file (rotated sources): normalise first, then crop.
    logger.debug('Zuschnitt fehlgeschlagen, zweiter Versuch mit normalisiertem Bild:', error);
    const upright = await manipulator.manipulateAsync(asset.uri, [], options);
    return run({ uri: upright.uri, width: upright.width, height: upright.height });
  }
}

function drawLook(file, edit, skiaModule = loadSkia(), fileSystem = loadFileSystem()) {
  return (async () => {
    const { Skia, ImageFormat } = skiaModule;
    const data = await Skia.Data.fromURI(file.uri);
    const image = Skia.Image.MakeImageFromEncoded(data);
    if (!image) throw new Error('decode failed');
    const width = image.width();
    const height = image.height();
    const surface = Skia.Surface.Make(width, height);
    if (!surface) throw new Error('surface failed');
    const paint = Skia.Paint();
    paint.setColorFilter(Skia.ColorFilter.MakeMatrix(editMatrix(edit)));
    surface.getCanvas().drawImageRect(image, Skia.XYWHRect(0, 0, width, height), Skia.XYWHRect(0, 0, width, height), paint);
    surface.flush();
    const bytes = surface.makeImageSnapshot().encodeToBytes(ImageFormat?.JPEG ?? 3, Math.round(RENDER_QUALITY * 100));
    if (!bytes?.length) throw new Error('encode failed');
    counter += 1;
    const out = new fileSystem.File(fileSystem.Paths.cache, `grow-post-${Date.now()}-${counter}.jpg`);
    out.create({ overwrite: true });
    // expo-file-system 58 made File.write() asynchronous: wait for it, or the upload can read a
    // file that is still being written.
    await out.write(bytes);
    return { uri: out.uri, width, height };
  })();
}

/**
 * Returns the asset to upload for one photo. Unedited photos are returned unchanged. Without the
 * manipulator a crop cannot be applied: the original is uploaded (the editor hides cropping then).
 */
export async function processPhoto(asset, aspect, edit, {
  manipulator = getManipulator(),
  filters = canFilter(),
  draw = drawLook,
} = {}) {
  const colour = filters && hasColorEdit(edit);
  if (!needsProcessing(asset, aspect, colour ? edit : { ...edit, filter: 'normal', adjust: {} })) return asset;
  if (!manipulator) return asset;
  let result;
  try {
    result = await cropAndResize(asset, aspect, edit, manipulator);
  } catch (error) {
    logger.debug('Beitragsbild konnte nicht zugeschnitten werden:', error);
    throw new MediaUploadError('MEDIA_EDIT_FAILED', 'Ein Foto konnte nicht bearbeitet werden. Bitte versuch es erneut oder wähle es neu aus.');
  }
  if (colour) {
    try {
      result = await draw(result, edit);
    } catch (error) {
      // Never post a different look than the one the user saw: stop and let them retry.
      logger.debug('Filter konnte nicht angewendet werden:', error);
      throw new MediaUploadError('MEDIA_EDIT_FAILED', 'Der Filter konnte nicht angewendet werden. Bitte versuch es erneut oder nimm „Normal“.');
    }
  }
  return toAsset(result, asset);
}
