import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { detectVideoType, readVideoInfo, stripVideoMetadata } from '../src/modules/media/videoInfo.js';

const fixture = (name: string) => readFile(new URL(`./fixtures/${name}`, import.meta.url));

function reader(bytes: Uint8Array) {
  const reads: Array<[number, number]> = [];
  const read = async (start: number, length: number) => {
    reads.push([start, length]);
    return bytes.subarray(start, start + length);
  };
  return { read, reads };
}

describe('video info without ffmpeg', () => {
  it.each([
    ['clip_end_moov.mp4', 'video/mp4', 64, 48],
    ['clip_faststart.mp4', 'video/mp4', 64, 48],
    ['clip_rotated.mov', 'video/quicktime', 48, 64],
  ])('reads %s', async (name, type, width, height) => {
    const bytes = new Uint8Array(await fixture(name));
    expect(detectVideoType(bytes.subarray(0, 16))).toBe(type);
    const { read, reads } = reader(bytes);
    const info = await readVideoInfo(read, bytes.byteLength);
    expect(info).toEqual({ durationMs: 2500, width, height });
    // Only headers and moov are read, never the whole file in one go.
    expect(reads.every(([, length]) => length < bytes.byteLength)).toBe(true);
  });

  it('rejects non-video and truncated files', async () => {
    expect(detectVideoType(new Uint8Array([0xff, 0xd8, 0xff, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull();
    const qt = new Uint8Array(16);
    qt.set([0, 0, 0, 20], 0);
    qt.set([...'ftypqt  '].map((char) => char.charCodeAt(0)), 4);
    expect(detectVideoType(qt)).toBe('video/quicktime');

    const bytes = new Uint8Array(await fixture('clip_end_moov.mp4'));
    const truncated = bytes.subarray(0, bytes.byteLength - 200);
    expect(await readVideoInfo(reader(truncated).read, truncated.byteLength)).toBeNull();
    const junk = new Uint8Array(4096);
    expect(await readVideoInfo(reader(junk).read, junk.byteLength)).toBeNull();
  });
});

describe('video metadata removal', () => {
  it('wipes location and title but keeps the video playable', async () => {
    const original = new Uint8Array(await fixture('clip_metadata.mov'));
    const text = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');
    expect(text(original)).toContain('+48.1351');
    expect(text(original)).toContain('Geheimer Titel');

    const { bytes, removed } = stripVideoMetadata(original);
    expect(removed).toBeGreaterThan(0);
    expect(bytes.byteLength).toBe(original.byteLength);
    expect(text(bytes)).not.toContain('+48.1351');
    expect(text(bytes)).not.toContain('Geheimer Titel');
    expect(await readVideoInfo(reader(bytes).read, bytes.byteLength)).toEqual({ durationMs: 2500, width: 64, height: 48 });
    // The input is not modified.
    expect(text(original)).toContain('+48.1351');
  });

  it('leaves files without metadata untouched', async () => {
    const original = new Uint8Array(await fixture('clip_faststart.mp4'));
    const { bytes } = stripVideoMetadata(original);
    expect(await readVideoInfo(reader(bytes).read, bytes.byteLength)).toEqual({ durationMs: 2500, width: 64, height: 48 });
  });
});
