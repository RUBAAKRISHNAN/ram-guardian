import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createDatabase, createPool } from './database/client.js';
import { logger } from './utils/logger.js';

const MAINTENANCE_INTERVAL_MS = 5 * 60_000;

async function main(): Promise<void> {
  const config = loadConfig();
  const pool = createPool(config.DATABASE_URL);
  const db = createDatabase(pool);
  const { app, services } = createApp(db, config);

  const server = app.listen(config.PORT, () => logger.info('RAM Guardian server listening', { port: config.PORT, env: config.NODE_ENV }));

  const runMaintenance = () =>
    services.transfers
      .maintenance()
      .then((r) => (r.expired || r.purged) && logger.info('transfer maintenance', r))
      .catch((err: unknown) => logger.error('maintenance failed', { error: err instanceof Error ? err.message : String(err) }));
  const timer = setInterval(runMaintenance, MAINTENANCE_INTERVAL_MS);
  timer.unref();
  void runMaintenance();

  const shutdown = (signal: string) => {
    logger.info('shutting down', { signal });
    clearInterval(timer);
    server.close(() => {
      pool.end().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
