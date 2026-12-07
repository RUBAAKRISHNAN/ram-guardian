import type { CookieOptions, Request, Response } from 'express';
import { currentToken, currentUser, SESSION_COOKIE } from '../middleware/auth.js';
import { valid } from '../middleware/validate.js';
import type { loginSchema, registerSchema } from '../schemas/index.js';
import { toPublicUser, type AuthService } from '../services/authService.js';

export function authController(auth: AuthService, opts: { secureCookies: boolean }) {
  const cookie = (expiresAt: string): CookieOptions => ({
    httpOnly: true,
    secure: opts.secureCookies,
    sameSite: 'lax',
    path: '/api',
    expires: new Date(expiresAt),
  });

  return {
    async register(_req: Request, res: Response) {
      const { body } = valid<{ body: typeof registerSchema }>(res);
      const result = await auth.register(body);
      res.cookie(SESSION_COOKIE, result.token, cookie(result.expiresAt)).status(201).json(result);
    },
    async login(_req: Request, res: Response) {
      const { body } = valid<{ body: typeof loginSchema }>(res);
      const result = await auth.login(body);
      res.cookie(SESSION_COOKIE, result.token, cookie(result.expiresAt)).json(result);
    },
    async logout(_req: Request, res: Response) {
      await auth.logout(currentToken(res));
      res.clearCookie(SESSION_COOKIE, { path: '/api' }).status(204).end();
    },
    async me(_req: Request, res: Response) {
      res.json({ user: toPublicUser({ ...currentUser(res), passwordHash: '' }) });
    },
  };
}
