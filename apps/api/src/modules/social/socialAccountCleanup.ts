import { z } from 'zod';
import { config } from '../../config/index.js';
import { getConfiguredMediaStorage, type MediaStorage } from '../media/r2Storage.js';

/**
 * Account deletion (S15): removes every Social-Profil file of a user from R2. All files of a user
 * live under social/<user_id>/ (uploads, re-encoded images, thumbnails, videos, posters).
 * Database rows go with the auth user (ON DELETE CASCADE, covered by integration tests).
 *
 * Call it from the account deletion flow BEFORE the auth user is deleted, so a storage outage
 * can stop the deletion and be retried instead of leaving files without an owner. Returns the
 * number of deleted objects; 0 when media storage is not configured.
 */
export async function purgeSocialMedia(
  userId: string,
  storage: MediaStorage | null = getConfiguredMediaStorage(config),
): Promise<number> {
  const id = z.string().uuid().parse(userId);
  if (!storage) return 0;
  return storage.deletePrefix(`social/${id}/`);
}
