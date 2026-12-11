/** Builds minimal ISO-BMFF files for tests: ftyp, mdat and a moov with mvhd and tracks. */

function box(type: string, ...children: Uint8Array[]): Uint8Array {
  const size = 8 + children.reduce((sum, child) => sum + child.byteLength, 0);
  const out = new Uint8Array(size);
  new DataView(out.buffer).setUint32(0, size);
  out.set(new TextEncoder().encode(type), 4);
  let offset = 8;
  for (const child of children) {
    out.set(child, offset);
    offset += child.byteLength;
  }
  return out;
}

function bytes(length: number, fill?: (view: DataView) => void): Uint8Array {
  const out = new Uint8Array(length);
  fill?.(new DataView(out.buffer));
  return out;
}

function mvhd(durationMs: number): Uint8Array {
  // version 0: flags(4) ctime(4) mtime(4) timescale(4) duration(4) + rest
  return box('mvhd', bytes(100, (view) => {
    view.setUint32(12, 1000);
    view.setUint32(16, durationMs);
  }));
}

function trak(handler: 'soun' | 'vide', width = 0, height = 0): Uint8Array {
  const tkhd = box('tkhd', bytes(84, (view) => {
    // matrix at 40, size at 76 (version 0)
    view.setInt32(40, 0x00010000);
    view.setInt32(56, 0x00010000);
    view.setUint32(76, width * 65536);
    view.setUint32(80, height * 65536);
  }));
  const hdlr = box('hdlr', bytes(25, (view) => {
    new Uint8Array(view.buffer).set(new TextEncoder().encode(handler), 8);
  }));
  return box('trak', tkhd, box('mdia', hdlr));
}

export function buildM4a({ durationMs = 5000, video = false, sound = true, metadata = false, brand = 'M4A ' } = {}): Uint8Array {
  const ftyp = box('ftyp', new TextEncoder().encode(`${brand}\0\0\0\0isomM4A `));
  const tracks = [...(sound ? [trak('soun')] : []), ...(video ? [trak('vide', 640, 480)] : [])];
  const udta = metadata ? [box('udta', new TextEncoder().encode('Location +52.52+013.40'))] : [];
  const moov = box('moov', mvhd(durationMs), ...tracks, ...udta);
  const mdat = box('mdat', bytes(64));
  const out = new Uint8Array(ftyp.byteLength + mdat.byteLength + moov.byteLength);
  out.set(ftyp, 0);
  out.set(mdat, ftyp.byteLength);
  out.set(moov, ftyp.byteLength + mdat.byteLength);
  return out;
}
