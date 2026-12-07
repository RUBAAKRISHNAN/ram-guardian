import cookieParser from 'cookie-parser';
import cors from 'cors';
import { sql } from 'drizzle-orm';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { AppConfig } from './config/env.js';
import type { Database } from './database/client.js';
import { asyncHandler } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createLimiters } from './middleware/rateLimit.js';
import { requestLogger } from './middleware/requestLogger.js';
import { apiRouter } from './routes/index.js';
import { RECEIVE_PAGE_HTML, RECEIVE_PAGE_JS } from './routes/receivePage.js';
import { AnalyticsService } from './services/analyticsService.js';
import { AuthService } from './services/authService.js';
import type { ServiceContext } from './services/context.js';
import { DeviceService } from './services/deviceService.js';
import { TransferService } from './services/transferService.js';
import { WorkspaceService } from './services/workspaceService.js';

export type AppOptions = Pick<
  AppConfig,
  'NODE_ENV' | 'BCRYPT_ROUNDS' | 'SESSION_TTL_DAYS' | 'SHARE_CODE_PEPPER' | 'CORS_ORIGINS' | 'ALLOW_ANY_EXTENSION_ORIGIN' | 'TRUST_PROXY' | 'RATE_LIMIT_ENABLED'
>;

export function createServices(ctx: ServiceContext) {
  const devices = new DeviceService(ctx);
  return {
    auth: new AuthService(ctx),
    devices,
    transfers: new TransferService(ctx, devices),
    workspaces: new WorkspaceService(ctx),
    analytics: new AnalyticsService(ctx),
  };
}
export type Services = ReturnType<typeof createServices>;

export function createApp(db: Database, config: AppOptions): { app: Express; services: Services } {
  const services = createServices({ db, config });
  const app = express();
  app.disable('x-powered-by');
  if (config.TRUST_PROXY) app.set('trust proxy', 1);

  const allowed = new Set(
    config.CORS_ORIGINS.split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  );
  app.use(helmet());
  app.use(
    '/api',
    cors({
      origin(origin, cb) {
        // Requests without Origin (curl, server-to-server) are not subject to CORS.
        if (!origin || allowed.has(origin) || (config.ALLOW_ANY_EXTENSION_ORIGIN && origin.startsWith('chrome-extension://'))) {
          return cb(null, true);
        }
        cb(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(requestLogger);

  const limiters = createLimiters(config.RATE_LIMIT_ENABLED);
  app.use('/api', limiters.global);

  app.get(
    '/api/health',
    asyncHandler(async (_req, res) => {
      try {
        await db.execute(sql`select 1`);
        res.json({ status: 'ok' });
      } catch {
        res.status(503).json({ status: 'unavailable', error: { code: 'database_unavailable', message: 'Database is not reachable' } });
      }
    }),
  );
  app.use('/api', apiRouter(services, limiters, { secureCookies: config.NODE_ENV === 'production' }));

  // Landing page for QR codes. The code lives in the URL fragment, which browsers never send to the server.
  app.get('/receive', (_req, res) => {
    res.type('html').send(RECEIVE_PAGE_HTML);
  });
  app.get('/receive.js', (_req, res) => {
    res.type('application/javascript').send(RECEIVE_PAGE_JS);
  });

  app.use(notFoundHandler);
  app.use(errorHandler);
  return { app, services };
}
