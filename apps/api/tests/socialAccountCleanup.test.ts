import { describe, expect, it, vi } from 'vitest';
import type { MediaStorage } from '../src/modules/media/r2Storage.js';
import { purgeSocialMedia } from '../src/modules/social/socialAccountCleanup.js';

describe('purgeSocialMedia', () => {
  it('deletes exactly the user prefix', async () => {
    const storage = { deletePrefix: vi.fn(async () => 7) } as unknown as MediaStorage;
    expect(await purgeSocialMedia('11111111-1111-4111-8111-111111111111', storage)).toBe(7);
    expect(storage.deletePrefix).toHaveBeenCalledWith('social/11111111-1111-4111-8111-111111111111/');
  });

  it('refuses anything that is not a user id and skips without storage', async () => {
    const storage = { deletePrefix: vi.fn() } as unknown as MediaStorage;
    await expect(purgeSocialMedia('', storage)).rejects.toThrow();
    await expect(purgeSocialMedia('../', storage)).rejects.toThrow();
    expect(storage.deletePrefix).not.toHaveBeenCalled();
    expect(await purgeSocialMedia('11111111-1111-4111-8111-111111111111', null)).toBe(0);
  });
});
