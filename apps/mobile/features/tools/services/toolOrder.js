import {
  ProfileApiError,
  requestProfileV1,
} from '../../profile/services/profiles';

const GOAL_CATEGORIES = new Set(['monthly', 'yearly', 'lifetime']);
const HABIT_ITEM_TYPES = new Set(['habit', 'collection']);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LOCAL_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_REORDER_ITEMS = 500;

export class ToolOrderApiError extends Error {
  constructor(message, { status = null, code = null } = {}) {
    super(message);
    this.name = 'ToolOrderApiError';
    this.status = status;
    this.code = code;
  }
}

function validationError(message) {
  return new ToolOrderApiError(message, { code: 'TOOL_ORDER_VALIDATION_ERROR' });
}

function requireExpectedUserId(expectedUserId) {
  if (typeof expectedUserId !== 'string' || !UUID_PATTERN.test(expectedUserId)) {
    throw validationError('A valid session owner is required.');
  }
  return expectedUserId;
}

function validateOrderedIds(orderedIds) {
  if (!Array.isArray(orderedIds) || orderedIds.length > MAX_REORDER_ITEMS) {
    throw validationError('ordered_ids must be an array.');
  }
  if (orderedIds.some(id => typeof id !== 'string' || !UUID_PATTERN.test(id))) {
    throw validationError('ordered_ids contains an invalid id.');
  }
  if (new Set(orderedIds).size !== orderedIds.length) {
    throw validationError('ordered_ids contains duplicates.');
  }
  return [...orderedIds];
}

function validateLocalDate(localDate) {
  if (typeof localDate !== 'string' || !LOCAL_DATE_PATTERN.test(localDate)) {
    throw validationError('local_date must use YYYY-MM-DD.');
  }
  const date = new Date(`${localDate}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== localDate) {
    throw validationError('local_date must be a real calendar date.');
  }
  return localDate;
}

function growWeekday(localDate) {
  const sundayBased = new Date(`${localDate}T00:00:00.000Z`).getUTCDay();
  return sundayBased === 0 ? 6 : sundayBased - 1;
}

function validateHabitItems(orderedItems) {
  if (!Array.isArray(orderedItems) || orderedItems.length > MAX_REORDER_ITEMS) {
    throw validationError('ordered_items must be an array.');
  }
  const keys = [];
  const normalized = orderedItems.map((item) => {
    if (
      !item || typeof item !== 'object' || Array.isArray(item)
      || Object.keys(item).some(key => key !== 'type' && key !== 'id')
      || !HABIT_ITEM_TYPES.has(item.type)
      || typeof item.id !== 'string' || !UUID_PATTERN.test(item.id)
    ) {
      throw validationError('ordered_items contains an invalid item.');
    }
    keys.push(`${item.type}:${item.id}`);
    return { type: item.type, id: item.id };
  });
  if (new Set(keys).size !== keys.length) {
    throw validationError('ordered_items contains duplicates.');
  }
  return normalized;
}

async function requestToolOrder(
  path,
  body,
  { expectedUserId, signal } = {},
  { method = 'PUT', normalize = () => null } = {},
) {
  const sessionUserId = requireExpectedUserId(expectedUserId);
  try {
    return await requestProfileV1(
      path,
      {
        method,
        ...(body === undefined ? {} : {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
        ...(signal ? { signal } : {}),
      },
      normalize,
      { expectedUserId: sessionUserId },
    );
  } catch (error) {
    if (!(error instanceof ProfileApiError)) throw error;
    throw new ToolOrderApiError('Tool order request failed.', {
      status: error.status,
      code: error.code,
    });
  }
}

function normalizeHabitOrder(payload) {
  const items = Array.isArray(payload?.items) ? payload.items : [];
  return items
    .filter(item => HABIT_ITEM_TYPES.has(item?.item_type)
      && typeof item?.item_id === 'string'
      && Number.isInteger(item?.position))
    .map(item => ({ item_type: item.item_type, item_id: item.item_id, position: item.position }));
}

function validateWeekday(weekday) {
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
    throw validationError('weekday must be an integer from 0 through 6.');
  }
  return weekday;
}

export async function getHabitTopLevelOrder(weekday, options) {
  return requestToolOrder(
    `/v1/tool-order/habits/${validateWeekday(weekday)}`,
    undefined,
    options,
    { method: 'GET', normalize: normalizeHabitOrder },
  );
}

export function isReorderScopeChanged(error) {
  return error?.code === 'REORDER_SCOPE_CHANGED';
}

export async function reorderTodos(orderedIds, options) {
  return requestToolOrder(
    '/v1/tool-order/todos',
    { ordered_ids: validateOrderedIds(orderedIds) },
    options,
  );
}

export async function reorderGoals(category, orderedIds, options) {
  if (!GOAL_CATEGORIES.has(category)) {
    throw validationError('Invalid goal category.');
  }
  return requestToolOrder(
    `/v1/tool-order/goals/${category}`,
    { ordered_ids: validateOrderedIds(orderedIds) },
    options,
  );
}

export async function reorderAffirmations(orderedIds, options) {
  return requestToolOrder(
    '/v1/tool-order/affirmations',
    { ordered_ids: validateOrderedIds(orderedIds) },
    options,
  );
}

export async function reorderHabitTopLevel(weekday, localDate, orderedItems, options) {
  validateWeekday(weekday);
  const validLocalDate = validateLocalDate(localDate);
  if (growWeekday(validLocalDate) !== weekday) {
    throw validationError('local_date does not match weekday.');
  }
  return requestToolOrder(
    `/v1/tool-order/habits/${weekday}`,
    {
      local_date: validLocalDate,
      ordered_items: validateHabitItems(orderedItems),
    },
    options,
  );
}

export async function reorderHabitCollection(collectionId, orderedHabitIds, options) {
  if (typeof collectionId !== 'string' || !UUID_PATTERN.test(collectionId)) {
    throw validationError('A valid collection id is required.');
  }
  return requestToolOrder(
    `/v1/tool-order/habit-collections/${collectionId}`,
    { ordered_ids: validateOrderedIds(orderedHabitIds) },
    options,
  );
}
