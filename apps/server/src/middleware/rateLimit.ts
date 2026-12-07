import type { Request, RequestHandler, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { AuthedLocals } from './auth.js';

const passthrough: RequestHandler = (_req, _res, next) => next();

function limiter(enabled: boolean, windowMs: number, limit: number, keyed: 'ip' | 'user'): RequestHandler {
  if (!enabled) return passthrough;
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req: Request, res: Response) => {
      const ip = req.ip ?? 'unknown';
      if (keyed === 'ip') return ip;
      const user = (res.locals.auth as AuthedLocals | undefined)?.user.id;
      return user ? `u:${user}` : ip;
    },
    handler: (_req, res) => {
      res.status(429).json({ error: { code: 'rate_limited', message: 'Too many requests. Please wait and try again.' } });
    },
  });
}

export function createLimiters(enabled: boolean) {
  return {
    /** Everything under /api. */
    global: limiter(enabled, 60_000, 300, 'ip'),
    /** Login / register: slows credential stuffing. */
    auth: limiter(enabled, 15 * 60_000, 20, 'ip'),
    /** Code lookups and claims: prevents brute-forcing sharing codes. */
    codeAttempts: limiter(enabled, 60_000, 10, 'user'),
    /** Creating transfers. */
    transferCreate: limiter(enabled, 60_000, 20, 'user'),
  };
}
