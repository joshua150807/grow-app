import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdminClient } from '../../integrations/supabase/adminClient.js';

const PROFILE_AVATAR_BUCKET = 'profile-avatars';
const READ_URL_EXPIRES_IN_SECONDS = 3_600;

export type AvatarUrlSigner = (paths: Array<string | null | undefined>) => Promise<Map<string, string>>;
type Warn = (context: Record<string, unknown>, message: string) => void;

/**
 * Signs many avatar paths with one storage call (lists: search, friends, members).
 * Failures never break the list; affected users simply have no avatar_url.
 */
export function createAvatarUrlSigner(
  supabase?: SupabaseClient,
  warn: Warn = (context, message) => console.warn(message, context),
): AvatarUrlSigner {
  return async (paths) => {
    const unique = [...new Set(paths.filter((path): path is string => typeof path === 'string' && path.length > 0))];
    const urls = new Map<string, string>();
    if (unique.length === 0) return urls;

    try {
      const { data, error } = await (supabase ?? getSupabaseAdminClient())
        .storage
        .from(PROFILE_AVATAR_BUCKET)
        .createSignedUrls(unique, READ_URL_EXPIRES_IN_SECONDS);

      if (error || !Array.isArray(data)) {
        warn({ event: 'community_avatar_sign_failed', category: 'storage_error' }, 'Community avatar URLs could not be signed');
        return urls;
      }

      for (const entry of data) {
        if (entry?.path && entry.signedUrl && !entry.error) urls.set(entry.path, entry.signedUrl);
      }
    } catch {
      warn({ event: 'community_avatar_sign_failed', category: 'storage_exception' }, 'Community avatar URLs could not be signed');
    }

    return urls;
  };
}
