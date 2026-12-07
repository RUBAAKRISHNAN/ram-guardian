import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { AuthService } from '../services/authService.js';
import { unauthorized } from '../utils/httpError.js';

export const SESSION_COOKIE = 'rg_session';

export interface AuthedLocals {
  user: { id: string; name: string; email: string; createdAt: Date };
  token: string;
}

/** Bearer token (extension) or HTTP-only cookie (web dashboard). */
export function readToken(req: Request): string | null {
  const header = req.get('authorization');
  if (header?.startsWith('Bearer ')) return header.slice(7).trim() || null;
  const cookie = (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
  return cookie || null;
}

export function requireAuth(auth: AuthService): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const token = readToken(req);
    if (!token || token.length > 128) return next(unauthorized());
    auth
      .authenticate(token)
      .then((result) => {
        if (!result) return next(unauthorized('Session expired or invalid'));
        const { passwordHash: _omit, ...user } = result.user;
        res.locals.auth = { user, token } satisfies AuthedLocals;
        next();
      })
      .catch(next);
  };
}

export function currentUser(res: Response): AuthedLocals['user'] {
  const auth = res.locals.auth as AuthedLocals | undefined;
  if (!auth) throw unauthorized();
  return auth.user;
}

export function currentToken(res: Response): string {
  return (res.locals.auth as AuthedLocals).token;
}

/** Wraps async handlers so rejections reach the error handler (Express 4). */
export function asyncHandler(fn: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return (req, res, next) => {
    fn(req, res).catch(next);
  };
}
