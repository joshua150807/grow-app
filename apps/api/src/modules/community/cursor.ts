import { z } from 'zod';
import { AppError } from '../../errors/appError.js';

/**
 * Keyset cursor over (created_at, id). `t` is the Postgres `created_at::text`
 * representation so microseconds survive (JS Date would truncate them).
 */
export type KeysetCursor = {
  t: string;
  id: string;
};

const POSTGRES_TIMESTAMPTZ_TEXT = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?([+-]\d{2}(:?\d{2})?|Z)$/;

const cursorSchema = z.object({
  t: z.string().max(40).regex(POSTGRES_TIMESTAMPTZ_TEXT),
  id: z.string().uuid(),
}).strict();

const MAX_CURSOR_LENGTH = 256;

export function encodeCursor(cursor: KeysetCursor): string {
  const parsed = cursorSchema.parse(cursor);
  return Buffer.from(JSON.stringify(parsed), 'utf8').toString('base64url');
}

export function decodeCursor(value: string): KeysetCursor {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_CURSOR_LENGTH || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw invalidCursor();
  }

  try {
    const json = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    const parsed = cursorSchema.safeParse(json);
    if (!parsed.success) throw invalidCursor();
    return parsed.data;
  } catch {
    throw invalidCursor();
  }
}

export function decodeOptionalCursor(value: string | undefined | null): KeysetCursor | null {
  if (value === undefined || value === null || value === '') return null;
  return decodeCursor(value);
}

function invalidCursor() {
  return new AppError(400, 'INVALID_CURSOR', 'The pagination cursor is invalid.');
}
