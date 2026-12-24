import { Pool, PoolClient, QueryResult, QueryResultRow, types } from 'pg';
import { env } from './env';

// Keep PostgreSQL DATE (OID 1082) as exact 'YYYY-MM-DD' strings (no UTC shift)
types.setTypeParser(1082, (val: string) => val);
// Parse PostgreSQL NUMERIC (OID 1700) as JS numbers (e.g., hours_worked)
types.setTypeParser(1700, (val: string) => parseFloat(val));

if (!env.databaseUrl) {
  console.warn('[FactoryOS] Warning: DATABASE_URL is not set. Database queries will fail until configured.');
}

export const pool = new Pool({
  connectionString: env.databaseUrl,
  ssl:
    env.databaseUrl.includes('supabase.co') ||
    env.databaseUrl.includes('supabase.com') ||
    env.nodeEnv === 'production'
      ? { rejectUnauthorized: false }
      : undefined,
});

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return pool.query<T>(text, params);
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
