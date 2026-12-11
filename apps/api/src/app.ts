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
  app.set('trust proxy', 1);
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
