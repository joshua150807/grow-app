import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import { findBlockedTerms } from '../moderation/wordFilter.js';
import { throwCommunityDbError } from '../community/communityErrors.js';
import { createShowcaseRepository, type ShowcaseAccessRow, type ShowcaseItemRow, type ShowcaseRepository } from './showcaseRepository.js';
import { showcaseInputSchema, type Showcase, type ShowcaseInput } from './showcaseSchemas.js';
import { profileIdParamsSchema } from './socialSchemas.js';

export type ShowcaseService = {
  getShowcase(user: AuthUser, params: unknown): Promise<Showcase>;
  replaceMyShowcase(user: AuthUser, body: unknown): Promise<Showcase>;
};

/** Owner always; nobody across a block; with 'followers' only accepted followers. */
export function canViewShowcase(viewerId: string, ownerId: string, access: ShowcaseAccessRow): boolean {
  if (viewerId === ownerId) return true;
  if (access.blocked) return false;
  return access.visibility === 'everyone' || access.follow_status === 'accepted';
}

function toShowcase(rows: ShowcaseItemRow[]): Showcase {
  const goal = rows.find((row) => row.kind === 'goal');
  return {
    visible: true,
    goal: goal ? { id: goal.id, title: goal.title, comment: goal.comment } : null,
    achievements: rows
      .filter((row) => row.kind === 'achievement')
      .map((row) => ({ id: row.id, title: row.title, comment: row.comment })),
    recommendations: rows
      .filter((row) => row.kind === 'recommendation')
      .map((row) => ({
        id: row.id,
        type: row.recommendation_type ?? 'other',
        title: row.title,
        comment: row.comment,
        link: row.link_url,
      })),
  };
}

const HIDDEN: Showcase = { visible: false, goal: null, achievements: [], recommendations: [] };

/** Same word filter as notes; the cards are public profile text. */
export function assertShowcaseTextAllowed(input: ShowcaseInput): void {
  const texts = [
    input.goal?.title, input.goal?.comment,
    ...input.achievements.flatMap((item) => [item.title, item.comment]),
    ...input.recommendations.flatMap((item) => [item.title, item.comment, item.link]),
  ].filter((text): text is string => Boolean(text));
  if (texts.some((text) => findBlockedTerms(text).length > 0)) {
    throw new AppError(422, 'SHOWCASE_NOT_ALLOWED', 'This text contains words that are not allowed.');
  }
}

export function createShowcaseService(repository: ShowcaseRepository = createShowcaseRepository()): ShowcaseService {
  return {
    async getShowcase(user, params) {
      const { id } = profileIdParamsSchema.parse(params);
      const access = await repository.getAccess(user.id, id);
      if (!access) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
      if (!canViewShowcase(user.id, id, access)) return HIDDEN;
      return toShowcase(await repository.listItems(id));
    },

    async replaceMyShowcase(user, body) {
      const input = showcaseInputSchema.parse(body);
      assertShowcaseTextAllowed(input);
      try {
        return toShowcase(await repository.replaceItems(user.id, input));
      } catch (error) {
        throwCommunityDbError(error);
      }
    },
  };
}
