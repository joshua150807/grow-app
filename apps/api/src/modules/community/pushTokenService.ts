import { z } from 'zod';
import type { AuthUser } from '../../auth/types.js';
import { throwCommunityDbError } from './communityErrors.js';
import { createPushRepository, type PushRepository } from './pushRepository.js';

const EXPO_TOKEN_PATTERN = /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$/;

export const registerPushTokenSchema = z.object({
  token: z.string().max(200).regex(EXPO_TOKEN_PATTERN),
  platform: z.enum(['ios', 'android']),
  app_version: z.string().trim().max(20).optional(),
}).strict();

export const deletePushTokenSchema = z.object({
  token: z.string().max(200).regex(EXPO_TOKEN_PATTERN),
}).strict();

export type PushTokenService = {
  register(user: AuthUser, body: unknown): Promise<void>;
  unregister(user: AuthUser, body: unknown): Promise<void>;
};

export function createPushTokenService(repository: PushRepository = createPushRepository()): PushTokenService {
  return {
    async register(user, body) {
      const input = registerPushTokenSchema.parse(body);
      try {
        await repository.upsertToken(user.id, input.token, input.platform, input.app_version ?? null);
      } catch (error) {
        throwCommunityDbError(error);
      }
    },

    async unregister(user, body) {
      const input = deletePushTokenSchema.parse(body);
      try {
        await repository.deleteToken(user.id, input.token);
      } catch (error) {
        throwCommunityDbError(error);
      }
    },
  };
}
