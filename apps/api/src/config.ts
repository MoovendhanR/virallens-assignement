import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const isProduction = process.env.NODE_ENV === 'production';

function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret && secret !== 'change-me-to-a-long-random-string') return secret;
  if (isProduction) throw new Error('JWT_SECRET must be set in production');
  // Local runs without JWT_SECRET: generate one and keep it in the git-ignored data/
  // folder, so restarting the server does not sign everyone out.
  const file = fileURLToPath(new URL('../../../data/.jwt-secret', import.meta.url));
  if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  const generated = randomBytes(32).toString('hex');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, generated, { mode: 0o600 });
  return generated;
}

export const config = {
  isProduction,
  // Not PORT: hosts set PORT for the public web server, which proxies /api to this port.
  port: Number(process.env.API_PORT ?? 4000),
  jwtSecret: jwtSecret(),
  sessionDays: 7,
  databaseUrl: process.env.DATABASE_URL || null,
  /** Folder for the embedded Postgres when DATABASE_URL is not set */
  dataDir: process.env.DATA_DIR ?? fileURLToPath(new URL('../../../data/pglite', import.meta.url)),
  gemini: {
    apiKey: process.env.GEMINI_API_KEY || null,
    chatModel: process.env.GEMINI_CHAT_MODEL ?? 'gemini-3.5-flash-lite',
    embedModel: process.env.GEMINI_EMBED_MODEL ?? 'gemini-embedding-001',
  },
  /** Must match vector(768) in schema.sql */
  embeddingDimensions: 768,
  retrieval: {
    /** Candidates from each search (vector and keyword) before fusion */
    candidates: 24,
    /** Sources given to the model */
    topK: 8,
  },
} as const;
