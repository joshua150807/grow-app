import { AppError, type AppErrorCode } from '../../errors/appError.js';

/**
 * Custom SQLSTATEs raised by the community RPCs (see supabase/migrations/*community*).
 * Postgres SQLSTATEs are five characters; the GR class is reserved for Grow.
 */
export const COMMUNITY_SQLSTATE = {
  NOT_FRIENDS: 'GRNFR',
  BLOCKED: 'GRBLK',
  MEMBER_LIMIT: 'GRLIM',
  FORBIDDEN: 'GRFOR',
  RATE_LIMITED: 'GRRLM',
  TERMS_REQUIRED: 'GRTOS',
  SUSPENDED: 'GRSUS',
  VIDEO_UNAVAILABLE: 'GRVID',
  EDIT_WINDOW_OVER: 'GREDT',
  CHAT_PIN_LIMIT: 'GRPIN',
  IMAGE_UNUSABLE: 'GRIMG',
  VOICE_UNUSABLE: 'GRAUD',
  MESSAGES_NOT_ALLOWED: 'GRNMA',
  MESSAGE_REQUEST_LIMIT: 'GRRQL',
} as const;

export type CommunityErrorContext = {
  /** Code used for P0002 (no_data_found). */
  notFound?: { code: AppErrorCode; message: string };
  /** Code used for 23505 (unique_violation) and 40001 (serialization_failure). */
  conflict?: { code: AppErrorCode; message: string };
  /** Message used for GRFOR (default: owner only). */
  forbiddenMessage?: string;
};

const DEFAULT_NOT_FOUND = { code: 'NOT_FOUND' as const, message: 'The requested resource was not found.' };
const DEFAULT_CONFLICT = { code: 'BAD_REQUEST' as const, message: 'The request conflicts with the current state.' };

function getSqlState(error: unknown): string | null {
  if (!error || typeof error !== 'object' || !('code' in error)) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : null;
}

/**
 * Maps a database / Supabase RPC error to a controlled AppError.
 * Unknown errors are returned unchanged so the global handler turns them into a 500
 * without leaking SQL details.
 */
export function mapCommunityDbError(error: unknown, context: CommunityErrorContext = {}): unknown {
  if (error instanceof AppError) return error;

  const notFound = context.notFound ?? DEFAULT_NOT_FOUND;
  const conflict = context.conflict ?? DEFAULT_CONFLICT;

  switch (getSqlState(error)) {
    case COMMUNITY_SQLSTATE.NOT_FRIENDS:
      return new AppError(403, 'NOT_FRIENDS', 'This action requires an accepted friendship.');
    case COMMUNITY_SQLSTATE.MESSAGES_NOT_ALLOWED:
      return new AppError(403, 'MESSAGES_NOT_ALLOWED', 'This person does not accept messages right now.');
    case COMMUNITY_SQLSTATE.MESSAGE_REQUEST_LIMIT:
      return new AppError(403, 'MESSAGE_REQUEST_LIMIT', 'More messages are possible once the request is accepted.');
    case COMMUNITY_SQLSTATE.BLOCKED:
      return new AppError(403, 'USER_BLOCKED', 'You cannot interact with this person.');
    case COMMUNITY_SQLSTATE.MEMBER_LIMIT:
      return new AppError(409, 'GROUP_MEMBER_LIMIT', 'The group member limit has been reached.');
    case COMMUNITY_SQLSTATE.FORBIDDEN:
      return new AppError(403, 'CONVERSATION_FORBIDDEN', context.forbiddenMessage ?? 'Only the group owner can do this.');
    case COMMUNITY_SQLSTATE.RATE_LIMITED:
      return new AppError(429, 'RATE_LIMITED', 'Too many requests. Please try again later.');
    case COMMUNITY_SQLSTATE.TERMS_REQUIRED:
      return new AppError(403, 'COMMUNITY_TERMS_REQUIRED', 'The community guidelines must be accepted first.');
    case COMMUNITY_SQLSTATE.SUSPENDED:
      return new AppError(403, 'COMMUNITY_SUSPENDED', 'Your community access is currently suspended.');
    case COMMUNITY_SQLSTATE.EDIT_WINDOW_OVER:
      return new AppError(403, 'EDIT_WINDOW_OVER', 'Messages can only be edited within 15 minutes.');
    case COMMUNITY_SQLSTATE.IMAGE_UNUSABLE:
      return new AppError(422, 'CHAT_IMAGE_UNUSABLE', 'This photo cannot be sent.');
    case COMMUNITY_SQLSTATE.VOICE_UNUSABLE:
      return new AppError(422, 'CHAT_VOICE_UNUSABLE', 'This voice message cannot be sent.');
    case COMMUNITY_SQLSTATE.CHAT_PIN_LIMIT:
      return new AppError(409, 'CHAT_PIN_LIMIT', 'At most 3 chats can be pinned.');
    case COMMUNITY_SQLSTATE.VIDEO_UNAVAILABLE:
      return new AppError(404, 'VIDEO_NOT_FOUND', 'This video is no longer available.');
    case 'P0002':
      return new AppError(404, notFound.code, notFound.message);
    case '23505':
    case '40001':
      return new AppError(409, conflict.code, conflict.message);
    case '22023':
    case '22P02':
    case '23514':
      return new AppError(400, 'BAD_REQUEST', 'The request is invalid.');
    default:
      return error;
  }
}

export function throwCommunityDbError(error: unknown, context?: CommunityErrorContext): never {
  throw mapCommunityDbError(error, context);
}
