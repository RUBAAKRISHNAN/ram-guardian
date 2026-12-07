import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { describeError } from '../utils/logger.js';

/** Applies pending SQL migrations from apps/server/drizzle. Run with `npm run db:migrate`. */
async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const here = dirname(fileURLToPath(import.meta.url));
  // Same relative location from src/database (tsx) and dist/database (bundled).
  const migrationsFolder = process.env.MIGRATIONS_DIR ?? resolve(here, '../../drizzle');
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder });
    console.log('Migrations applied');
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  console.error('Migration failed:', describeError(err));
  process.exit(1);
});
