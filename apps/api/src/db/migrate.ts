import { readFileSync } from 'node:fs';
import { getDb } from './index.js';

const schemaSql = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

/** Applies the idempotent schema. On real Postgres the role must be allowed to SET ROLE docchat_app. */
export async function migrate(): Promise<void> {
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.exec(schemaSql);
    // Lets the connecting role switch to docchat_app (a no-op for superusers).
    await tx.query(`DO $$ BEGIN EXECUTE format('GRANT docchat_app TO %I', current_user); EXCEPTION WHEN others THEN NULL; END $$`);
  });
}
