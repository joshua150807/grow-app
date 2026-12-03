import { getPgPool } from '../db/client.js';

export type ProfileRoleLookup = (userId: string) => Promise<string | null>;

/** Reads the authoritative role from public.profiles (the same source the RLS policies use). */
export function createProfileRoleLookup(db: Pick<ReturnType<typeof getPgPool>, 'query'> | null = null): ProfileRoleLookup {
  return async (userId) => {
    const pool = db ?? getPgPool();
    const result = await pool.query<{ role: string | null }>(
      'select role from public.profiles where id = $1',
      [userId],
    );
    return result.rows[0]?.role ?? null;
  };
}
