import { z } from 'zod';
import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import { createAvatarUrlSigner, type AvatarUrlSigner } from './avatarUrls.js';
import { uuidSchema } from './communitySchemas.js';
import {
  createPeopleRepository,
  type PeopleRepository,
  type PersonRow,
  type SuggestionReason,
  type SuggestionRow,
} from './peopleRepository.js';

export const SUGGESTION_LIMIT = 30;
export const RANDOM_SUGGESTION_LIMIT = 10;
export const MUTUAL_FRIENDS_LIMIT = 50;

export const peopleUserParamsSchema = z.object({ userId: uuidSchema }).strict();
export const mutualFriendsParamsSchema = z.object({ id: uuidSchema }).strict();

/** IANA zone names such as "Europe/Berlin" or "America/Argentina/Buenos_Aires". */
export const timeZoneSchema = z.string().trim().min(1).max(64).regex(/^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+){0,2}$/);

export type PersonView = { id: string; username: string; avatar_url: string | null };

export type SuggestionView = {
  user: PersonView;
  reason: SuggestionReason;
  mutual_count: number;
  is_private: boolean;
};

export type PeopleService = {
  listSuggestions(user: AuthUser): Promise<{ suggestions: SuggestionView[] }>;
  dismiss(user: AuthUser, params: unknown): Promise<void>;
  mutualFriends(user: AuthUser, params: unknown): Promise<{ count: number; users: PersonView[] }>;
  /** Stores the device time zone; invalid values are ignored (the heartbeat must not fail). */
  rememberTimeZone(user: AuthUser, value: unknown): Promise<void>;
};

export function createPeopleService(
  repository: PeopleRepository = createPeopleRepository(),
  signAvatars: AvatarUrlSigner = createAvatarUrlSigner(),
): PeopleService {
  const person = (row: PersonRow, avatars: Map<string, string>): PersonView => ({
    id: row.id,
    username: row.username,
    avatar_url: row.avatar_path ? avatars.get(row.avatar_path) ?? null : null,
  });

  return {
    async listSuggestions(user) {
      const known = await repository.listKnownSuggestions(user.id, SUGGESTION_LIMIT);
      const random = await repository.listRandomSuggestions(
        user.id,
        known.map((row) => row.id),
        Math.min(RANDOM_SUGGESTION_LIMIT, SUGGESTION_LIMIT - known.length),
      );
      const rows: SuggestionRow[] = [...known, ...random];
      const avatars = await signAvatars(rows.map((row) => row.avatar_path));
      return {
        suggestions: rows.map((row) => ({
          user: person(row, avatars),
          reason: row.reason,
          mutual_count: row.mutual_count,
          is_private: row.is_private,
        })),
      };
    },

    async dismiss(user, params) {
      const { userId } = peopleUserParamsSchema.parse(params);
      if (userId === user.id || !(await repository.isVisible(user.id, userId))) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
      }
      await repository.dismiss(user.id, userId);
    },

    async mutualFriends(user, params) {
      const { id } = mutualFriendsParamsSchema.parse(params);
      if (id === user.id || !(await repository.isVisible(user.id, id))) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
      }
      const result = await repository.listMutualFriends(user.id, id, MUTUAL_FRIENDS_LIMIT);
      const avatars = await signAvatars(result.users.map((row) => row.avatar_path));
      return { count: result.count, users: result.users.map((row) => person(row, avatars)) };
    },

    async rememberTimeZone(user, value) {
      const parsed = timeZoneSchema.safeParse(value);
      if (!parsed.success) return;
      await repository.setTimeZone(user.id, parsed.data);
    },
  };
}
