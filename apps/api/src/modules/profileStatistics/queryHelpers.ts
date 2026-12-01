import type pg from 'pg';

export type Queryable = Pick<pg.Pool, 'query'>;
export type Warn = (context: Record<string, unknown>, message: string) => void;

/** undefined_table / undefined_column: base tables live partly outside the repo migrations. */
const SCHEMA_DRIFT_CODES = new Set(['42P01', '42703']);

export type OptionalQuery = <T extends pg.QueryResultRow, R>(
  section: string,
  sql: string,
  params: unknown[],
  map: (rows: T[]) => R,
) => Promise<R | null>;

/**
 * Runs a query and maps its rows. A schema mismatch (missing table or column) is logged and returns `null`
 * so that a single statistics section degrades to "Keine Daten" instead of failing the whole response.
 * Every other error is rethrown.
 */
export function createOptionalQuery(db: Queryable, warn: Warn): OptionalQuery {
  return async (section, sql, params, map) => {
    try {
      const result = await db.query(sql, params);
      return map(result.rows as never);
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      if (code && SCHEMA_DRIFT_CODES.has(code)) {
        warn({ section, code }, 'Statistics section unavailable because of a schema mismatch.');
        return null;
      }
      throw error;
    }
  };
}

export function num(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Parses user-entered numbers such as "80", "82,5" or 82.5. Anything else ("80kg", "", "abc") is `null`
 * so that it is ignored instead of corrupting sums.
 */
export function parseUserNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^\d+([.,]\d+)?$/.test(trimmed)) return null;
  const parsed = Number(trimmed.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

/** SQL expression that converts a user-entered text value to numeric, or NULL when it is not a plain number. */
export function safeNumericSql(textExpression: string): string {
  return `(case when trim(${textExpression}) ~ '^[0-9]+([.,][0-9]+)?$'
    then replace(trim(${textExpression}), ',', '.')::numeric end)`;
}

export function round(value: number, digits = 0): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
