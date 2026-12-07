import type pg from 'pg';

type Queryable = Pick<pg.Pool, 'query'>;

// community_* (Community V1) and social_* (Social-Profil, same security model).
const FUNCTION_NAME = /^(community|social)_[a-z_]+$/;
const PARAM_NAME = /^input_[a-z_]+$/;

/**
 * Calls a community SECURITY DEFINER function directly over Postgres (named notation),
 * independent of the Supabase/PostgREST schema cache (see AGENTS.md and the PGRST202 notes in
 * docs/architecture-security-review-notes.md). Names are whitelisted; values are always bound
 * parameters. Custom SQLSTATEs (GRNFR, …) arrive as `error.code` like before.
 */
export async function callCommunityFunction<T = unknown>(
  db: Queryable,
  name: string,
  params: Record<string, unknown>,
): Promise<T> {
  if (!FUNCTION_NAME.test(name)) throw new Error(`Invalid community function name: ${name}`);
  const entries = Object.entries(params);
  for (const [key] of entries) {
    if (!PARAM_NAME.test(key)) throw new Error(`Invalid community function parameter: ${key}`);
  }

  const args = entries.map(([key], index) => `${key} => $${index + 1}`).join(', ');
  const result = await db.query<{ result: T }>(
    `select public.${name}(${args}) as result`,
    entries.map(([, value]) => value),
  );
  return result.rows[0]?.result as T;
}
