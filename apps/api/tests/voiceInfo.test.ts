import { describe, expect, it } from 'vitest';
import { readAudioInfo, stripVideoMetadata } from '../src/modules/media/videoInfo.js';
import { formatVoiceDuration, voiceFallbackText } from '../src/modules/community/chatVoice.js';
import { buildM4a } from './helpers/m4a.js';

const reader = (file: Uint8Array) => async (start: number, length: number) => file.subarray(start, start + length);

describe('voice recordings (B5)', () => {
  it('reads the duration of an audio-only M4A file', async () => {
    const file = buildM4a({ durationMs: 12_345 });
    expect(await readAudioInfo(reader(file), file.byteLength)).toEqual({ durationMs: 12_345 });
  });

  it.each([
    ['a video track', buildM4a({ video: true })],
    ['no sound track', buildM4a({ sound: false, video: true })],
    ['a QuickTime file', buildM4a({ brand: 'qt  ' })],
    ['not an ISO-BMFF file', new TextEncoder().encode('OggS........................')],
  ])('refuses files with %s', async (_label, file) => {
    expect(await readAudioInfo(reader(file), file.byteLength)).toBeNull();
  });

  it('removes metadata without changing the size', () => {
    const file = buildM4a({ metadata: true });
    const cleaned = stripVideoMetadata(file);
    expect(cleaned.removed).toBe(1);
    expect(cleaned.bytes.byteLength).toBe(file.byteLength);
    expect(new TextDecoder().decode(cleaned.bytes)).not.toContain('Location');
  });

  it('formats durations and the fallback text for old builds', () => {
    expect(formatVoiceDuration(7_400)).toBe('0:07');
    expect(formatVoiceDuration(90_000)).toBe('1:30');
    expect(formatVoiceDuration(600_000)).toBe('10:00');
    expect(voiceFallbackText(12_000)).toBe('🎤 Sprachnachricht (0:12)');
    expect(voiceFallbackText()).toBe('🎤 Sprachnachricht');
  });
});
