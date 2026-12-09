import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { processImage } from '../src/modules/media/imageProcessor.js';

async function photo(width: number, height: number, withExif = true) {
  const image = sharp({ create: { width, height, channels: 3, background: { r: 40, g: 120, b: 60 } } }).jpeg();
  return new Uint8Array(await (withExif
    ? image.withExif({ IFD0: { Make: 'TestCam', Model: 'Phone' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '52/1 31/1 0/1' } }).toBuffer()
    : image.toBuffer()));
}

describe('image processing', () => {
  it('caps the long edge at 1440 px and creates a 480 px thumbnail', async () => {
    const result = await processImage(await photo(3000, 2000));
    expect(result).toMatchObject({ width: 1440, height: 960 });
    const thumb = await sharp(result.thumb).metadata();
    expect([thumb.width, thumb.height]).toEqual([480, 320]);
  });

  it('removes all metadata (GPS, camera)', async () => {
    const input = await photo(800, 600);
    expect((await sharp(input).metadata()).exif).toBeDefined();
    const result = await processImage(input);
    expect((await sharp(result.display).metadata()).exif).toBeUndefined();
    expect((await sharp(result.thumb).metadata()).exif).toBeUndefined();
  });

  it('does not enlarge small images and outputs JPEG', async () => {
    const result = await processImage(await photo(300, 400, false));
    expect(result).toMatchObject({ width: 300, height: 400 });
    expect((await sharp(result.display).metadata()).format).toBe('jpeg');
  });

  it('rejects files that are not images', async () => {
    await expect(processImage(new TextEncoder().encode('not an image at all'))).rejects.toThrow();
  });
});
