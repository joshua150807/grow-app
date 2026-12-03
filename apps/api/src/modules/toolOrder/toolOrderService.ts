import { ZodError, type z } from 'zod';
import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import {
  goalCategoryParamsSchema,
  habitCollectionParamsSchema,
  habitOrderRequestSchema,
  habitWeekdayParamsSchema,
  orderedIdsRequestSchema,
} from './toolOrderSchemas.js';
import { createToolOrderRepository, type ToolOrderRepository } from './toolOrderRepository.js';

export type ToolOrderService = ReturnType<typeof createToolOrderService>;

function parse<T extends z.ZodTypeAny>(schema: T, value: unknown): z.output<T> {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Tool order input is invalid.', error.flatten());
    }
    throw error;
  }
}

function errorCode(error: unknown): string | null {
  return error && typeof error === 'object' && typeof (error as { code?: unknown }).code === 'string'
    ? (error as { code: string }).code : null;
}

function errorMessage(error: unknown): string {
  return error && typeof error === 'object' && typeof (error as { message?: unknown }).message === 'string'
    ? (error as { message: string }).message : '';
}

async function reorder(operation: () => Promise<void>) {
  try {
    await operation();
  } catch (error) {
    if (errorCode(error) === 'P0001' && errorMessage(error).includes('REORDER_SCOPE_CHANGED')) {
      throw new AppError(409, 'REORDER_SCOPE_CHANGED', 'The reorder scope has changed. Reload and try again.');
    }
    if (['22023', '22P02', '23514'].includes(errorCode(error) ?? '')) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Tool order input is invalid.');
    }
    throw error;
  }
}

function growWeekday(localDate: string): number {
  const sundayBased = new Date(`${localDate}T00:00:00.000Z`).getUTCDay();
  return sundayBased === 0 ? 6 : sundayBased - 1;
}

export function createToolOrderService(
  repository: ToolOrderRepository = createToolOrderRepository(),
) {
  return {
    async getHabitOrder(user: AuthUser, paramsValue: unknown) {
      const { weekday } = parse(habitWeekdayParamsSchema, paramsValue);
      return repository.getHabitOrder(user.id, weekday);
    },
    async reorderTodos(user: AuthUser, body: unknown) {
      const { ordered_ids: orderedIds } = parse(orderedIdsRequestSchema, body);
      await reorder(() => repository.reorderTodos(user.id, orderedIds));
    },
    async reorderGoals(user: AuthUser, paramsValue: unknown, body: unknown) {
      const { category } = parse(goalCategoryParamsSchema, paramsValue);
      const { ordered_ids: orderedIds } = parse(orderedIdsRequestSchema, body);
      await reorder(() => repository.reorderGoals(user.id, category, orderedIds));
    },
    async reorderAffirmations(user: AuthUser, body: unknown) {
      const { ordered_ids: orderedIds } = parse(orderedIdsRequestSchema, body);
      await reorder(() => repository.reorderAffirmations(user.id, orderedIds));
    },
    async reorderHabits(user: AuthUser, paramsValue: unknown, body: unknown) {
      const { weekday } = parse(habitWeekdayParamsSchema, paramsValue);
      const input = parse(habitOrderRequestSchema, body);
      if (growWeekday(input.local_date) !== weekday) {
        throw new AppError(400, 'VALIDATION_ERROR', 'local_date does not match weekday.');
      }
      await reorder(() => repository.reorderHabits(user.id, weekday, input));
    },
    async reorderHabitCollection(user: AuthUser, paramsValue: unknown, body: unknown) {
      const { collectionId } = parse(habitCollectionParamsSchema, paramsValue);
      const { ordered_ids: orderedIds } = parse(orderedIdsRequestSchema, body);
      await reorder(() => repository.reorderHabitCollection(user.id, collectionId, orderedIds));
    },
  };
}
