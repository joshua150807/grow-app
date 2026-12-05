import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import {
  adminVideoRatingParamsSchema,
  adminVideoRatingsResponseSchema,
  type AdminVideoRatingsResponse,
} from './adminVideoRatingSchemas.js';
import {
  createAdminVideoRatingRepository,
  type AdminVideoRatingRepository,
} from './adminVideoRatingRepository.js';

const ADMIN_ROLES = new Set(['admin', 'ceo']);

export type AdminVideoRatingService = {
  listRatings(user: AuthUser, params: unknown): Promise<AdminVideoRatingsResponse>;
};

function parseParams(params: unknown) {
  const parsed = adminVideoRatingParamsSchema.safeParse(params);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid video id.');
  }
  return parsed.data;
}

export function createAdminVideoRatingService(
  repository: AdminVideoRatingRepository = createAdminVideoRatingRepository(),
): AdminVideoRatingService {
  // Same source of truth as the database policies (profiles.role, e.g. "Admins can read all
  // videos"); a role claim on the token is accepted as well, like requireAdminOrCeo.
  async function requireAdminOrCeo(user: AuthUser) {
    if (user.role && ADMIN_ROLES.has(user.role)) return;
    const profileRole = await repository.getProfileRole(user.id);
    if (!profileRole || !ADMIN_ROLES.has(profileRole)) {
      throw new AppError(403, 'FORBIDDEN', 'Admin or CEO access is required.');
    }
  }

  return {
    async listRatings(user, params) {
      const { videoId } = parseParams(params);
      await requireAdminOrCeo(user);
      const rows = await repository.listRatingsForVideo(videoId);
      return adminVideoRatingsResponseSchema.parse({
        videoId,
        ratings: rows.map((row) => ({
          userId: row.user_id,
          username: row.username ?? null,
          rating: row.rating ?? 'unknown',
          ratedAt: row.rated_at ?? null,
        })),
      });
    },
  };
}
