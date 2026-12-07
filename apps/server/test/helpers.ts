import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { createApp, type AppOptions } from '../src/app.js';
import type { Database } from '../src/database/client.js';
import * as schema from '../src/database/schema.js';

const migrationsFolder = resolve(dirname(fileURLToPath(import.meta.url)), '../drizzle');

export const TEST_CONFIG: AppOptions = {
  NODE_ENV: 'test',
  BCRYPT_ROUNDS: 4,
  SESSION_TTL_DAYS: 7,
  SHARE_CODE_PEPPER: 'test-pepper-test-pepper-test-pepper-0123',
  CORS_ORIGINS: 'chrome-extension://abcdefghijklmnop',
  ALLOW_ANY_EXTENSION_ORIGIN: false,
  TRUST_PROXY: false,
  RATE_LIMIT_ENABLED: false,
};

/** Fresh in-memory PostgreSQL (PGlite) with all migrations applied. */
export async function createTestDb(): Promise<{ db: Database; client: PGlite }> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  return { db: db as unknown as Database, client };
}

export async function createTestApp(overrides: Partial<AppOptions> = {}) {
  const { db, client } = await createTestDb();
  const { app, services } = createApp(db, { ...TEST_CONFIG, ...overrides });
  return { app, db, client, services };
}

let counter = 0;

/** Registers a user, signs in, and registers a device. Returns an authorized agent helper. */
export async function signUp(app: Parameters<typeof request>[0], name = 'User') {
  counter += 1;
  const email = `user${counter}-${Date.now()}@example.com`;
  const reg = await request(app).post('/api/auth/register').send({ name, email, password: 'correct horse 42' });
  if (reg.status !== 201) throw new Error(`register failed: ${reg.status} ${JSON.stringify(reg.body)}`);
  const token = reg.body.token as string;
  const auth = { Authorization: `Bearer ${token}` };
  const dev = await request(app).post('/api/devices').set(auth).send({ deviceName: 'Chrome on Windows', profileLabel: `${name} profile` });
  return { token, auth, email, userId: reg.body.user.id as string, deviceId: dev.body.device.id as string };
}

export const sampleTabs = [
  { title: 'Docs', url: 'https://developer.chrome.com/docs/extensions', faviconUrl: 'https://developer.chrome.com/favicon.ico', position: 0 },
  { title: 'Repo', url: 'https://github.com/example/repo', position: 1 },
  { title: 'Search', url: 'https://www.google.com/search?q=ram', position: 2 },
];
