/**
 * Email + password accounts with a signed session cookie.
 *
 * The session is a JWT in an httpOnly, SameSite=Lax cookie: JavaScript in the
 * page cannot read it (limits XSS damage) and cross-site requests do not carry
 * it (limits CSRF). The web app and API share an origin through the Next.js
 * proxy, so no CORS is needed.
 */
import bcrypt from 'bcryptjs';
import { Router, type NextFunction, type Request, type Response } from 'express';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { loginSchema, signupSchema, type User } from '@docchat/shared';
import { z } from 'zod';
import { config } from './config.js';
import { getDb, withUser } from './db/index.js';
import { HttpError, parseBody } from './http.js';

export const SESSION_COOKIE = 'docchat_session';

declare module 'express-serve-static-core' {
  interface Request {
    userId?: string;
  }
}

interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  created_at: Date;
}

const toUser = (u: UserRow): User => ({
  id: u.id,
  name: u.name,
  email: u.email,
  createdAt: new Date(u.created_at).toISOString(),
});

function setSession(res: Response, userId: string): void {
  const token = jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: `${config.sessionDays}d` });
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    maxAge: config.sessionDays * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

function clearSession(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

/** Rejects the request with 401 unless it carries a valid session. */
export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
  if (!token) return next(new HttpError(401, 'Please sign in.', 'UNAUTHENTICATED'));
  try {
    const payload = jwt.verify(token, config.jwtSecret) as { sub: string };
    req.userId = payload.sub;
    next();
  } catch {
    next(new HttpError(401, 'Your session has expired. Please sign in again.', 'UNAUTHENTICATED'));
  }
}

// A real hash to compare against when the email is unknown, so response time
// does not reveal which emails have accounts.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

export function authRouter(): Router {
  const router = Router();
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many attempts. Please wait a few minutes and try again.' },
  });

  router.post('/signup', limiter, async (req, res) => {
    const input = parseBody(signupSchema, req.body);
    const hash = await bcrypt.hash(input.password, 12);
    const rows = await getDb().query<UserRow>(
      `INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING RETURNING *`,
      [input.email, input.name, hash],
    );
    const user = rows[0];
    if (!user) throw new HttpError(409, 'An account with this email already exists. Try signing in.', 'EMAIL_TAKEN');
    setSession(res, user.id);
    res.status(201).json({ user: toUser(user) });
  });

  router.post('/login', limiter, async (req, res) => {
    const input = parseBody(loginSchema, req.body);
    const [user] = await getDb().query<UserRow>(`SELECT * FROM users WHERE email = $1`, [input.email]);
    const ok = await bcrypt.compare(input.password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !ok) throw new HttpError(401, 'Email or password is incorrect.', 'BAD_CREDENTIALS');
    setSession(res, user.id);
    res.json({ user: toUser(user) });
  });

  router.post('/logout', (_req, res) => {
    clearSession(res);
    res.status(204).end();
  });

  router.get('/me', requireAuth, async (req, res) => {
    const [user] = await withUser(req.userId!, (tx) => tx.query<UserRow>(`SELECT * FROM users WHERE id = $1`, [req.userId]));
    if (!user) {
      clearSession(res);
      throw new HttpError(401, 'Please sign in.', 'UNAUTHENTICATED');
    }
    res.json({ user: toUser(user) });
  });

  /**
   * Deletes the account and everything in it. Every user table cascades from
   * users, so one DELETE removes documents, versions, original files, chunks
   * and their embeddings, conversations, messages and queued jobs.
   */
  router.delete('/me', requireAuth, limiter, async (req, res) => {
    const { password } = parseBody(z.object({ password: z.string().min(1) }), req.body);
    const [user] = await getDb().query<UserRow>(`SELECT * FROM users WHERE id = $1`, [req.userId]);
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      throw new HttpError(401, 'Password is incorrect.', 'BAD_CREDENTIALS');
    }
    await getDb().query(`DELETE FROM users WHERE id = $1`, [req.userId]);
    clearSession(res);
    res.status(204).end();
  });

  return router;
}
