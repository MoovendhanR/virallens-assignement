import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const isProduction = process.env.NODE_ENV === 'production';

function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret && secret !== 'change-me-to-a-long-random-string') return secret;
  if (isProduction) throw new Error('JWT_SECRET must be set in production');
  // Dev only: sessions reset when the server restarts.
  return randomBytes(32).toString('hex');
}

export const config = {
  isProduction,
  port: Number(process.env.API_PORT ?? process.env.PORT ?? 4000),
  jwtSecret: jwtSecret(),
  sessionDays: 7,
  databaseUrl: process.env.DATABASE_URL || null,
  /** Folder for the embedded Postgres when DATABASE_URL is not set */
  dataDir: process.env.DATA_DIR ?? fileURLToPath(new URL('../../../data/pglite', import.meta.url)),
  gemini: {
    apiKey: process.env.GEMINI_API_KEY || null,
    chatModel: process.env.GEMINI_CHAT_MODEL ?? 'gemini-2.5-flash',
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
