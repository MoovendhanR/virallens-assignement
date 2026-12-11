/**
 * Database access. Two backends behind one small interface:
 *  - real Postgres (pg) when DATABASE_URL is set, e.g. Neon in production
 *  - PGlite, an embedded Postgres with pgvector, otherwise (no install needed)
 *
 * All request code goes through `withUser`, which runs the callback in a
 * transaction as the restricted `docchat_app` role with `app.user_id` set, so
 * row-level security limits every query to that user's rows.
 */
import { mkdirSync } from 'node:fs';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import { config } from '../config.js';

export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Runs one or more statements without parameters (used by migrations). */
  exec(sql: string): Promise<void>;
}

export interface Database extends Queryable {
  kind: 'postgres' | 'embedded';
  /** Runs fn in a transaction as the table owner (migrations, auth, worker bookkeeping). */
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function pgDatabase(url: string): Database {
  const pool = new pg.Pool({
    // Hosted Postgres (Neon) hands out sslmode=require; ask for full certificate
    // verification explicitly, which is what pg does today and will not silently
    // weaken in pg 9.
    connectionString: url.replace(/sslmode=(require|prefer|verify-ca)\b/, 'sslmode=verify-full'),
    max: 10,
  });
  const wrap = (client: pg.Pool | pg.PoolClient): Queryable => ({
    async query<T>(sql: string, params: unknown[] = []) {
      const result = await client.query(sql, params);
      return result.rows as T[];
    },
    async exec(sql: string) {
      await client.query(sql);
    },
  });
  return {
    kind: 'postgres',
    ...wrap(pool),
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(wrap(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

function embeddedDatabase(dataDir: string | null): Database {
  if (dataDir) mkdirSync(dataDir, { recursive: true });
  const db = new PGlite({ ...(dataDir ? { dataDir } : {}), extensions: { vector } });
  // PGlite has a single connection; serialise transactions so they never interleave.
  let chain: Promise<unknown> = Promise.resolve();
  return {
    kind: 'embedded',
    async query<T>(sql: string, params: unknown[] = []) {
      await chain;
      const result = await db.query<T>(sql, params);
      return result.rows;
    },
    async exec(sql: string) {
      await chain;
      await db.exec(sql);
    },
    transaction<T>(fn: (tx: Queryable) => Promise<T>) {
      const run = chain.then(() =>
        db.transaction(async (tx) =>
          fn({
            async query<R>(sql: string, params: unknown[] = []) {
              return (await tx.query<R>(sql, params)).rows;
            },
            async exec(sql: string) {
              await tx.exec(sql);
            },
          }),
        ),
      );
      chain = run.catch(() => {});
      return run;
    },
    close: () => db.close(),
  };
}

let instance: Database | null = null;

export function getDb(): Database {
  if (!instance) {
    instance = config.databaseUrl ? pgDatabase(config.databaseUrl) : embeddedDatabase(config.dataDir);
  }
  return instance;
}

/** For tests: use a fresh in-memory embedded database. */
export function useInMemoryDb(): Database {
  instance = embeddedDatabase(null);
  return instance;
}

/**
 * Runs fn as `userId` under row-level security. Use this for everything a
 * request does with user content.
 */
export function withUser<T>(userId: string, fn: (tx: Queryable) => Promise<T>): Promise<T> {
  return getDb().transaction(async (tx) => {
    await tx.query('SET LOCAL ROLE docchat_app');
    await tx.query(`SELECT set_config('app.user_id', $1, true)`, [userId]);
    return fn(tx);
  });
}
