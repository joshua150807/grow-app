/**
 * Minimal ISO-BMFF (MP4/MOV) reader, no ffmpeg: checks the container, then reads duration and
 * display size from moov/mvhd and the video track's tkhd. Works with range reads so a 100 MB
 * file is never loaded whole; moov may sit at the start ("fast start") or at the end.
 */
export const VIDEO_CONTENT_TYPES = ['video/mp4', 'video/quicktime'] as const;
export type VideoContentType = (typeof VIDEO_CONTENT_TYPES)[number];

export const VIDEO_EXTENSIONS: Record<VideoContentType, string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
};

/** moov larger than this is not plausible for clips of at most a minute. */
export const MAX_MOOV_BYTES = 8 * 1024 * 1024;
const MAX_TOP_LEVEL_BOXES = 64;

export type VideoInfo = { durationMs: number; width: number | null; height: number | null };

export type RangeReader = (start: number, length: number) => Promise<Uint8Array>;

const ascii = (bytes: Uint8Array, offset: number, length = 4) => String.fromCharCode(...bytes.subarray(offset, offset + length));
const u32 = (view: DataView, offset: number) => view.getUint32(offset);
const u64 = (view: DataView, offset: number) => Number(view.getBigUint64(offset));

/** "ftyp" at offset 4; brand qt → QuickTime, anything else ISO-BMFF → MP4. */
export function detectVideoType(prefix: Uint8Array): VideoContentType | null {
  if (prefix.length < 12 || ascii(prefix, 4) !== 'ftyp') return null;
  const brand = ascii(prefix, 8);
  if (brand === 'qt  ') return 'video/quicktime';
  if (/^[\x20-\x7e]{4}$/.test(brand)) return 'video/mp4';
  return null;
}

type Box = { type: string; start: number; size: number; header: number };

function readBoxes(data: Uint8Array, from: number, to: number): Box[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const boxes: Box[] = [];
  let offset = from;
  while (offset + 8 <= to) {
    let size = u32(view, offset);
    let header = 8;
    if (size === 1) {
      if (offset + 16 > to) break;
      size = u64(view, offset + 8);
      header = 16;
    } else if (size === 0) {
      size = to - offset;
    }
    if (size < header || offset + size > to) break;
    boxes.push({ type: ascii(data, offset + 4), start: offset, size, header });
    offset += size;
  }
  return boxes;
}

/** Duration from mvhd plus the first track with a size in tkhd (rotation swaps width/height). */
export function parseMoov(moov: Uint8Array): VideoInfo | null {
  const view = new DataView(moov.buffer, moov.byteOffset, moov.byteLength);
  const children = readBoxes(moov, 8, moov.byteLength);
  const mvhd = children.find((box) => box.type === 'mvhd');
  if (!mvhd) return null;
  const body = mvhd.start + mvhd.header;
  const version = moov[body];
  const timescale = version === 1 ? u32(view, body + 20) : u32(view, body + 12);
  const duration = version === 1 ? u64(view, body + 24) : u32(view, body + 16);
  if (!timescale || !duration) return null;

  let width: number | null = null;
  let height: number | null = null;
  for (const trak of children.filter((box) => box.type === 'trak')) {
    const tkhd = readBoxes(moov, trak.start + trak.header, trak.start + trak.size).find((box) => box.type === 'tkhd');
    if (!tkhd) continue;
    const tBody = tkhd.start + tkhd.header;
    const tVersion = moov[tBody];
    // version 0: 4 flags+ver, 4 ctime, 4 mtime, 4 track, 4 reserved, 4 duration = 24; v1 adds 12
    const matrixOffset = tBody + (tVersion === 1 ? 36 : 24) + 8 + 2 + 2 + 2 + 2;
    const sizeOffset = matrixOffset + 36;
    if (sizeOffset + 8 > tkhd.start + tkhd.size) continue;
    const w = u32(view, sizeOffset) / 65536;
    const h = u32(view, sizeOffset + 4) / 65536;
    if (w <= 0 || h <= 0) continue;
    const a = view.getInt32(matrixOffset) / 65536;
    const b = view.getInt32(matrixOffset + 4) / 65536;
    const rotated = Math.abs(a) < 0.01 && Math.abs(Math.abs(b) - 1) < 0.01;
    width = Math.round(rotated ? h : w);
    height = Math.round(rotated ? w : h);
    break;
  }
  return { durationMs: Math.round((duration / timescale) * 1000), width, height };
}

/** B5: chat voice messages are M4A (AAC in an ISO-BMFF container). */
export const AUDIO_CONTENT_TYPES = ['audio/mp4'] as const;
export type AudioContentType = (typeof AUDIO_CONTENT_TYPES)[number];

export type MoovTracks = { sound: number; video: number };

/** Counts sound and video tracks by their mdia/hdlr handler type. */
export function moovTracks(moov: Uint8Array): MoovTracks {
  const tracks = { sound: 0, video: 0 };
  for (const trak of readBoxes(moov, 8, moov.byteLength).filter((box) => box.type === 'trak')) {
    const mdia = readBoxes(moov, trak.start + trak.header, trak.start + trak.size).find((box) => box.type === 'mdia');
    if (!mdia) continue;
    const hdlr = readBoxes(moov, mdia.start + mdia.header, mdia.start + mdia.size).find((box) => box.type === 'hdlr');
    if (!hdlr || hdlr.size < hdlr.header + 12) continue;
    // FullBox: version+flags (4), pre_defined (4), handler_type (4).
    const handler = ascii(moov, hdlr.start + hdlr.header + 8);
    if (handler === 'soun') tracks.sound += 1;
    if (handler === 'vide') tracks.video += 1;
  }
  return tracks;
}

async function readMoov(read: RangeReader, totalBytes: number): Promise<Uint8Array | null> {
  let offset = 0;
  for (let count = 0; count < MAX_TOP_LEVEL_BOXES && offset + 8 <= totalBytes; count += 1) {
    const header = await read(offset, 16);
    if (header.length < 8) return null;
    const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
    let size = u32(view, 0);
    const type = ascii(header, 4);
    if (size === 1) {
      if (header.length < 16) return null;
      size = u64(view, 8);
    } else if (size === 0) {
      size = totalBytes - offset;
    }
    if (size < 8 || offset + size > totalBytes) return null;
    if (type === 'moov') {
      if (size > MAX_MOOV_BYTES) return null;
      const moov = await read(offset, size);
      return moov.length === size ? moov : null;
    }
    offset += size;
  }
  return null;
}

/**
 * B5: a voice recording must be an ISO-BMFF file with at least one sound track and no video
 * track. Returns the duration, or null when the file is not such a recording.
 */
export async function readAudioInfo(read: RangeReader, totalBytes: number): Promise<{ durationMs: number } | null> {
  const prefix = await read(0, 16);
  if (!detectVideoType(prefix) || detectVideoType(prefix) === 'video/quicktime') return null;
  const moov = await readMoov(read, totalBytes);
  if (!moov) return null;
  const tracks = moovTracks(moov);
  if (tracks.sound < 1 || tracks.video > 0) return null;
  const info = parseMoov(moov);
  return info ? { durationMs: info.durationMs } : null;
}

/** Walks the top-level boxes with small range reads, then parses moov. null = not a usable video. */
export async function readVideoInfo(read: RangeReader, totalBytes: number): Promise<VideoInfo | null> {
  let offset = 0;
  for (let count = 0; count < MAX_TOP_LEVEL_BOXES && offset + 8 <= totalBytes; count += 1) {
    const header = await read(offset, 16);
    if (header.length < 8) return null;
    const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
    let size = u32(view, 0);
    const type = ascii(header, 4);
    if (size === 1) {
      if (header.length < 16) return null;
      size = u64(view, 8);
    } else if (size === 0) {
      size = totalBytes - offset;
    }
    if (size < 8 || offset + size > totalBytes) return null;
    if (type === 'moov') {
      if (size > MAX_MOOV_BYTES) return null;
      const moov = await read(offset, size);
      if (moov.length !== size) return null;
      return parseMoov(moov);
    }
    offset += size;
  }
  return null;
}

/** Boxes that may hold personal data (location, device, title). */
const METADATA_BOXES = new Set(['udta', 'meta']);
/** Containers searched for metadata boxes. */
const CONTAINER_BOXES = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'dinf']);

/**
 * Removes metadata (GPS location, device, title) without re-encoding: every udta/meta box at the
 * top level or inside moov/trak/... becomes a "free" box of the same size with zeroed content, so
 * no sample offset moves and the file stays playable. Returns a copy and the number of boxes wiped.
 */
export function stripVideoMetadata(input: Uint8Array): { bytes: Uint8Array; removed: number } {
  const bytes = new Uint8Array(input);
  let removed = 0;
  const free = [0x66, 0x72, 0x65, 0x65];
  const walk = (from: number, to: number, depth: number) => {
    if (depth > 8) return;
    for (const box of readBoxes(bytes, from, to)) {
      if (METADATA_BOXES.has(box.type)) {
        bytes.set(free, box.start + 4);
        bytes.fill(0, box.start + box.header, box.start + box.size);
        removed += 1;
      } else if (CONTAINER_BOXES.has(box.type)) {
        walk(box.start + box.header, box.start + box.size, depth + 1);
      }
    }
  };
  walk(0, bytes.byteLength, 0);
  return { bytes, removed };
}
