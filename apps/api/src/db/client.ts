import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema/index.js';

const { Pool } = pg;

export type ApiDatabase = NodePgDatabase<typeof schema>;

let cachedPool: pg.Pool | null = null;
let cachedDb: ApiDatabase | null = null;

function getDatabaseUrl(): string {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not configured.');
  }

  return databaseUrl;
}

// Without limits a stalled connection or a lock wait kept a request (e.g. saving a training)
// pending forever. Client-side only (no startup parameters), so this also works behind the
// Supabase connection pooler.
export const PG_POOL_TIMEOUTS = {
  connectionTimeoutMillis: 10_000,
  query_timeout: 30_000,
  keepAlive: true,
} as const;

export function getPgPool(): pg.Pool {
  if (!cachedPool) {
    cachedPool = new Pool({
      connectionString: getDatabaseUrl(),
      ...PG_POOL_TIMEOUTS,
    });
    // An idle client that loses its connection emits 'error' on the pool; unhandled, that would
    // take the whole API process down. The broken client is discarded by pg automatically.
    cachedPool.on('error', (error) => {
      console.error('[db] idle Postgres client error:', error.message);
    });
  }

  return cachedPool;
}

export function getDb(): ApiDatabase {
  if (!cachedDb) {
    cachedDb = drizzle(getPgPool(), { schema });
  }

  return cachedDb;
}

export async function closeDb(): Promise<void> {
  if (cachedPool) {
    await cachedPool.end();
  }

  cachedPool = null;
  cachedDb = null;
}
