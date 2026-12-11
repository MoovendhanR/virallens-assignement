import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import type { Health } from '@docchat/shared';
import { authRouter } from './auth.js';
import { chatRouter } from './chat/routes.js';
import { getDb } from './db/index.js';
import { documentsRouter } from './documents/routes.js';
import { errorHandler } from './http.js';
import { getLlm } from './llm/index.js';

export function createApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  // Requests reach the API through the Next.js proxy (one hop). On Render they
  // also pass Cloudflare and Render's load balancer (measured: TRUST_PROXY_HOPS=3).
  // Getting this right gives each visitor their own rate limit instead of one
  // shared by everyone, and a forged X-Forwarded-For cannot pick the key.
  app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 1));
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    const health: Health = { ok: true, aiProvider: getLlm().name, database: getDb().kind };
    res.json(health);
  });

  app.use('/api/auth', authRouter());
  app.use('/api/documents', documentsRouter());
  app.use('/api/conversations', chatRouter());

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });
  app.use(errorHandler);
  return app;
}
