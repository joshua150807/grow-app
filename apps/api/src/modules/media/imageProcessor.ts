import sharp from 'sharp';

/** Long edge of the stored image (scope: 1440 px) and of the grid/feed thumbnail. */
export const DISPLAY_MAX_EDGE = 1440;
export const THUMB_MAX_EDGE = 480;
/** Refuse decompression bombs: ~50 megapixels is far above any phone photo after the app shrinks it. */
const MAX_INPUT_PIXELS = 50_000_000;

export type ProcessedImage = {
  display: Uint8Array;
  thumb: Uint8Array;
  width: number;
  height: number;
};

export type ImageProcessor = (input: Uint8Array) => Promise<ProcessedImage>;

/**
 * Re-encodes every upload: applies the EXIF orientation, drops all metadata (GPS position,
 * camera data) and stores a JPEG of at most 1440 px plus a 480 px thumbnail. Throws for files
 * that are not decodable images.
 */
export const processImage: ImageProcessor = async (input) => {
  const base = () => sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' }).rotate();

  const display = await base()
    .resize({ width: DISPLAY_MAX_EDGE, height: DISPLAY_MAX_EDGE, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });

  const thumb = await base()
    .resize({ width: THUMB_MAX_EDGE, height: THUMB_MAX_EDGE, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 78, mozjpeg: true })
    .toBuffer();

  return {
    display: new Uint8Array(display.data),
    thumb: new Uint8Array(thumb),
    width: display.info.width,
    height: display.info.height,
  };
};
