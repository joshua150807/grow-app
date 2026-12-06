import type { AuthUser } from './types.js';
import type { ProfileRoleLookup } from './profileRoleRepository.js';
import { AppError } from '../errors/appError.js';

const ADMIN_ROLES = new Set(['admin', 'ceo']);

export function requireAdminOrCeo(user: AuthUser): void {
  if (!user.role || !ADMIN_ROLES.has(user.role)) {
    throw new AppError(403, 'FORBIDDEN', 'Admin or CEO access is required.');
  }
}

/**
 * Admin check against public.profiles.role instead of the JWT app_metadata role.
 * Used by new endpoints (community moderation) so backend and RLS share one source of truth.
 */
export async function requireAdminOrCeoFromProfile(user: AuthUser, lookupRole: ProfileRoleLookup): Promise<void> {
  const role = await lookupRole(user.id);

  if (!role || !ADMIN_ROLES.has(role)) {
    throw new AppError(403, 'FORBIDDEN', 'Admin or CEO access is required.');
  }
}
