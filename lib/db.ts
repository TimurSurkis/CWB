import 'server-only';
import pg from 'pg';
import type { Pool, PoolClient } from 'pg';

declare global {
  var cwbPool: Pool | undefined;
}

export const db = globalThis.cwbPool ?? new pg.Pool({ connectionString: process.env.DATABASE_URL });
if (process.env.NODE_ENV === 'development') globalThis.cwbPool = db;

export async function inTransaction<T>(action: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await action(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
