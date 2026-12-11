import type { NextFunction, Request, Response } from 'express';
import { ZodError, type ZodType } from 'zod';

/** An error with an HTTP status that is safe to show the user. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    const first = result.error.issues[0];
    const field = first?.path.join('.') || 'request';
    throw new HttpError(400, `${field}: ${first?.message ?? 'invalid'}`, 'VALIDATION', result.error.issues);
  }
  return result.data;
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, code: err.code, details: err.details });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: 'Invalid request', code: 'VALIDATION', details: err.issues });
    return;
  }
  const status = (err as { status?: number }).status;
  if (status === 413 || (err as { code?: string }).code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({ error: 'File is too large. The limit is 25 MB.', code: 'TOO_LARGE' });
    return;
  }
  // Log the error, never the request body (it may contain document text or passwords).
  console.error(`[error] ${req.method} ${req.path}`, err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
}
