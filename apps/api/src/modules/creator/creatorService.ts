import type { AuthUser } from '../../auth/types.js';
import { requireAdminOrCeo } from '../../auth/permissions.js';
import { AppError } from '../../errors/appError.js';
import {
  CREATOR_REAPPLY_DAYS,
  creatorApplicationDecisionRequestSchema,
  creatorApplicationRequestSchema,
  creatorApplicationResponseSchema,
  listCreatorApplicationsQuerySchema,
  listCreatorApplicationsResponseSchema,
  myCreatorApplicationResponseSchema,
  type CreatorApplicationInput,
  type CreatorApplicationResponse,
  type ListCreatorApplicationsResponse,
  type MyCreatorApplicationResponse,
} from './creatorSchemas.js';
import {
  createCreatorRepository,
  type CreatorApplicationRow,
  type CreatorRepository,
} from './creatorRepository.js';

const OPEN_CREATOR_APPLICATION_STATUSES = new Set(['pending', 'requested']);
const REVIEWED_CREATOR_APPLICATION_STATUSES = new Set(['approved', 'rejected']);
const INITIAL_CREATOR_APPLICATION_STATUS = 'pending';
const APPLICATION_STATUS_PRIORITY = new Map([
  ['pending', 0],
  ['requested', 1],
]);

export type CreatorService = {
  getMyCreatorApplication(user: AuthUser): Promise<MyCreatorApplicationResponse>;
  listCreatorApplicationsForAdmin(
    user: AuthUser,
    filters: unknown,
  ): Promise<ListCreatorApplicationsResponse>;
  decideCreatorApplicationForAdmin(
    user: AuthUser,
    applicationId: string,
    input: unknown,
  ): Promise<CreatorApplicationResponse>;
  createCreatorApplication(
    user: AuthUser,
    input: unknown,
  ): Promise<CreatorApplicationResponse>;
};

function nullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function nullableStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;

  const strings = value.filter((item): item is string => typeof item === 'string');
  return strings.length > 0 ? strings : null;
}

function mapCreatorApplicationRow(
  row: CreatorApplicationRow,
): CreatorApplicationResponse {
  return creatorApplicationResponseSchema.parse({
    id: row.id,
    user_id: row.user_id,
    motivation: row.motivation,
    experience: nullableString(row.experience),
    content_focus: nullableString(row.content_focus),
    social_links: nullableStringArray(row.social_links),
    status: row.status,
    rejection_reason: nullableString(row.rejection_reason),
    reviewed_at: row.reviewed_at === undefined ? undefined : nullableString(row.reviewed_at),
    username: row.username === undefined ? undefined : nullableString(row.username),
    created_at: nullableString(row.created_at),
    updated_at: nullableString(row.updated_at),
  });
}

function mapMyCreatorApplicationResponse(
  application: CreatorApplicationRow | null,
): MyCreatorApplicationResponse {
  if (!application) {
    return myCreatorApplicationResponseSchema.parse({
      status: 'none',
      application: null,
    });
  }

  const mappedApplication = mapCreatorApplicationRow(application);

  return myCreatorApplicationResponseSchema.parse({
    status: mappedApplication.status,
    application: mappedApplication,
  });
}

function sortCreatorApplicationsForAdmin(
  applications: CreatorApplicationRow[],
): CreatorApplicationRow[] {
  return [...applications].sort((left, right) => {
    const leftPriority = APPLICATION_STATUS_PRIORITY.get(left.status) ?? 10;
    const rightPriority = APPLICATION_STATUS_PRIORITY.get(right.status) ?? 10;

    if (leftPriority !== rightPriority) {
      return leftPriority - rightPriority;
    }

    return String(right.created_at ?? '').localeCompare(String(left.created_at ?? ''));
  });
}

function isCreatorApplicationConflictError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;

  const candidate = error as {
    code?: unknown;
    message?: unknown;
    details?: unknown;
    hint?: unknown;
  };

  const text = [
    candidate.message,
    candidate.details,
    candidate.hint,
  ]
    .filter((value): value is string => typeof value === 'string')
    .join(' ')
    .toLowerCase();

  return candidate.code === '23505' && text.includes('creator');
}

function getErrorCode(error: unknown): unknown {
  if (!error || typeof error !== 'object') return null;

  return (error as { code?: unknown }).code;
}

function getErrorText(error: unknown): string {
  if (!error || typeof error !== 'object') return '';

  const candidate = error as {
    message?: unknown;
    details?: unknown;
    hint?: unknown;
  };

  return [
    candidate.message,
    candidate.details,
    candidate.hint,
  ]
    .filter((value): value is string => typeof value === 'string')
    .join(' ')
    .toLowerCase();
}

function isCreatorApplicationNotFoundError(error: unknown): boolean {
  return getErrorCode(error) === 'P0002'
    || getErrorText(error).includes('creator application not found');
}

function isCreatorApplicationAlreadyReviewedError(error: unknown): boolean {
  return getErrorCode(error) === '23505'
    || getErrorText(error).includes('already been reviewed');
}

function isInvalidCreatorApplicationDecisionError(error: unknown): boolean {
  return getErrorCode(error) === '22023'
    || getErrorText(error).includes('invalid creator application decision')
    || getErrorText(error).includes('rejection_reason is required');
}

function isForbiddenCreatorApplicationDecisionError(error: unknown): boolean {
  return getErrorCode(error) === '42501';
}

function throwCreatorApplicationExists(): never {
  throw new AppError(
    409,
    'CREATOR_APPLICATION_EXISTS',
    'An open creator application already exists for this user.',
  );
}

function throwCreatorApplicationNotFound(): never {
  throw new AppError(
    404,
    'CREATOR_APPLICATION_NOT_FOUND',
    'Creator application was not found.',
  );
}

function throwCreatorApplicationAlreadyReviewed(): never {
  throw new AppError(
    409,
    'CREATOR_APPLICATION_ALREADY_REVIEWED',
    'Creator application has already been reviewed.',
  );
}

/** Earliest time for a new application after a rejection; null when there is no wait. */
export function creatorReapplyAt(application: Pick<CreatorApplicationRow, 'status' | 'reviewed_at' | 'updated_at'> | null): Date | null {
  if (!application || application.status !== 'rejected') return null;
  const reviewed = application.reviewed_at ?? application.updated_at;
  if (!reviewed) return null;
  const reviewedAt = new Date(reviewed);
  if (Number.isNaN(reviewedAt.getTime())) return null;
  return new Date(reviewedAt.getTime() + CREATOR_REAPPLY_DAYS * 24 * 60 * 60 * 1000);
}

export function createCreatorService(
  creatorRepository: CreatorRepository = createCreatorRepository(),
  now: () => Date = () => new Date(),
): CreatorService {
  return {
    async getMyCreatorApplication(user: AuthUser): Promise<MyCreatorApplicationResponse> {
      const latestApplication =
        await creatorRepository.getLatestCreatorApplicationByUserId(user.id);

      return mapMyCreatorApplicationResponse(latestApplication);
    },

    async listCreatorApplicationsForAdmin(
      user: AuthUser,
      filters: unknown,
    ): Promise<ListCreatorApplicationsResponse> {
      requireAdminOrCeo(user);

      const parsedFilters = listCreatorApplicationsQuerySchema.parse(filters);
      const result = await creatorRepository.listCreatorApplications(parsedFilters);
      const applications = sortCreatorApplicationsForAdmin(result.applications)
        .map(mapCreatorApplicationRow);

      return listCreatorApplicationsResponseSchema.parse({
        applications,
        pagination: {
          limit: parsedFilters.limit,
          page: parsedFilters.page,
          has_more: result.hasMore,
        },
      });
    },

    async decideCreatorApplicationForAdmin(
      user: AuthUser,
      applicationId: string,
      input: unknown,
    ): Promise<CreatorApplicationResponse> {
      requireAdminOrCeo(user);

      const decisionInput = creatorApplicationDecisionRequestSchema.parse(input);
      const application = await creatorRepository.getCreatorApplicationById(applicationId);

      if (!application) {
        throwCreatorApplicationNotFound();
      }

      if (REVIEWED_CREATOR_APPLICATION_STATUSES.has(application.status)) {
        throwCreatorApplicationAlreadyReviewed();
      }

      try {
        const updatedApplication =
          await creatorRepository.updateCreatorApplicationDecision(applicationId, {
            ...decisionInput,
            reviewerId: user.id,
          });

        return mapCreatorApplicationRow(updatedApplication);
      } catch (error) {
        if (isCreatorApplicationNotFoundError(error)) {
          throwCreatorApplicationNotFound();
        }

        if (isCreatorApplicationAlreadyReviewedError(error)) {
          throwCreatorApplicationAlreadyReviewed();
        }

        if (isInvalidCreatorApplicationDecisionError(error)) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid creator application decision.');
        }

        if (isForbiddenCreatorApplicationDecisionError(error)) {
          throw new AppError(403, 'FORBIDDEN', 'Admin or CEO access is required.');
        }

        throw error;
      }
    },

    async createCreatorApplication(
      user: AuthUser,
      input: unknown,
    ): Promise<CreatorApplicationResponse> {
      const applicationInput: CreatorApplicationInput =
        creatorApplicationRequestSchema.parse(input);

      const latestApplication =
        await creatorRepository.getLatestCreatorApplicationByUserId(user.id);

      if (
        latestApplication &&
        OPEN_CREATOR_APPLICATION_STATUSES.has(latestApplication.status)
      ) {
        throwCreatorApplicationExists();
      }

      if (await creatorRepository.getCreatorByUserId(user.id)) {
        throw new AppError(409, 'CREATOR_ALREADY_APPROVED', 'This account already has creator access.');
      }

      const reapplyAt = creatorReapplyAt(latestApplication);
      if (reapplyAt && reapplyAt.getTime() > now().getTime()) {
        throw new AppError(
          409,
          'CREATOR_APPLICATION_COOLDOWN',
          `A new application is possible from ${reapplyAt.toISOString()}.`,
          { can_reapply_at: reapplyAt.toISOString() },
        );
      }

      try {
        const createdApplication =
          await creatorRepository.createCreatorApplicationForUser(user.id, {
            ...applicationInput,
            status: INITIAL_CREATOR_APPLICATION_STATUS,
          });

        return mapCreatorApplicationRow(createdApplication);
      } catch (error) {
        if (isCreatorApplicationConflictError(error)) {
          throwCreatorApplicationExists();
        }

        throw error;
      }
    },
  };
}
