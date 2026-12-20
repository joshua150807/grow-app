import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import { config } from '../../config/index.js';
import { createGrowPointsService, type GrowPointsService } from '../growPoints/growPointsService.js';
import { createDeepWorkSessionRepository, type DeepWorkSessionRepository } from './deepWorkSessionRepository.js';
import { deepWorkSessionRequestSchema } from './profileStatsSchemas.js';

export type DeepWorkSessionService = ReturnType<typeof createDeepWorkSessionService>;

export function createDeepWorkSessionService(
  repository: DeepWorkSessionRepository = createDeepWorkSessionRepository(),
  growPoints: Pick<GrowPointsService, 'awardDeepWorkSession'> | null = config.NODE_ENV === 'test' ? null : createGrowPointsService(),
) {
  return {
    async create(user: AuthUser, body: unknown) {
      const input = deepWorkSessionRequestSchema.parse(body);
      const result = await repository.insertOrFind(user.id, input);
      if (!result.created && (
        result.session.duration_seconds !== input.duration_seconds
        || Date.parse(result.session.completed_at) !== Date.parse(input.completed_at)
      )) {
        throw new AppError(409, 'DEEP_WORK_SESSION_CONFLICT', 'Deep-work session id is already used with different data.');
      }
      if (result.created && growPoints) {
        await growPoints.awardDeepWorkSession(user.id, {
          id: result.session.client_session_id,
          durationSeconds: result.session.duration_seconds,
          completedAt: result.session.completed_at,
        });
      }
      return result;
    },
  };
}
