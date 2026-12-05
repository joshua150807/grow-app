import { z } from 'zod';

export const uuidSchema = z.string().uuid();

export const uuidParamsSchema = z.object({ id: uuidSchema }).strict();

/**
 * Username search/lookup input. Accepts dots because legacy registrations allowed them
 * (apps/mobile/app/(auth)/register.jsx) even though profile edits do not.
 */
export const usernameQuerySchema = z.string()
  .trim()
  .min(3)
  .max(30)
  .regex(/^[a-zA-Z0-9_.]+$/)
  .transform((value) => value.toLowerCase());

/** Client-generated idempotency key (uuid or the deep-work style fallback id). */
export const clientMessageIdSchema = z.string()
  .trim()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9:_-]+$/);

export const pageLimitSchema = (fallback: number, max: number) => z.coerce.number().int().min(1).max(max).default(fallback);

/** Escapes LIKE wildcards. `_` is valid in usernames, so it must be matched literally. */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}
