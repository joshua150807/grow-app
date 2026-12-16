import { describe, expect, it } from 'vitest';
import { stableSigning } from '../src/modules/media/r2Storage.js';

describe('stable read links (S22h)', () => {
  it('signs at the start of the window, so links repeat within it and stay valid long enough', () => {
    const window = 30 * 60;
    const start = Date.UTC(2026, 11, 14, 10, 0, 0);
    const a = stableSigning(start + 60_000, 3600, window);
    const b = stableSigning(start + 29 * 60_000, 3600, window);
    expect(a).toEqual(b);
    expect(a.signingDate?.getTime()).toBe(start);
    expect(a.expiresIn).toBe(3600 + window);
    // Handed out at the end of the window, it is still valid for the full hour.
    expect((a.signingDate!.getTime() + a.expiresIn * 1000) - (start + window * 1000 - 1)).toBeGreaterThanOrEqual(3600 * 1000);
    expect(stableSigning(start + window * 1000, 3600, window).signingDate?.getTime()).toBe(start + window * 1000);
  });

  it('keeps plain links without a window and caps at seven days', () => {
    expect(stableSigning(Date.now(), 300)).toEqual({ expiresIn: 300 });
    expect(stableSigning(Date.now(), 300, 0)).toEqual({ expiresIn: 300 });
    expect(stableSigning(Date.now(), 7 * 24 * 3600, 1800).expiresIn).toBe(7 * 24 * 3600);
  });
});
