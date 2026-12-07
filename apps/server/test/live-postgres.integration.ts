import { and, count, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { AppOptions } from '../src/app.js';
import type { Database } from '../src/database/client.js';
import * as schema from '../src/database/schema.js';
import { devices, transferSessions, users, workspaces, workspaceTabs } from '../src/database/schema.js';

const connectionString = process.env.RAM_GUARDIAN_TEST_DATABASE_URL;
const migrationsFolder = resolve(dirname(fileURLToPath(import.meta.url)), '../drizzle');
const config: AppOptions = {
  NODE_ENV: 'test',
  BCRYPT_ROUNDS: 4,
  SESSION_TTL_DAYS: 1,
  SHARE_CODE_PEPPER: 'live-postgres-integration-test-pepper',
  CORS_ORIGINS: '',
  ALLOW_ANY_EXTENSION_ORIGIN: false,
  TRUST_PROXY: false,
  RATE_LIMIT_ENABLED: false,
};

describe.skipIf(!connectionString)('live PostgreSQL integration', () => {
  let pool: pg.Pool;
  let db: Database;
  let app: ReturnType<typeof createApp>['app'];
  let testEmail = '';

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString, max: 4 });
    const client = await pool.connect();
    try {
      const { rows } = await client.query<{ database_name: string }>('select current_database() as database_name');
      if (!/(^|[_-])test($|[_-])/i.test(rows[0]?.database_name ?? '')) {
        throw new Error('Refusing to run migrations: RAM_GUARDIAN_TEST_DATABASE_URL must point to a dedicated database with "test" in its name');
      }
    } finally {
      client.release();
    }

    const migrationDb = drizzle(pool, { schema });
    await migrate(migrationDb, { migrationsFolder });
    db = migrationDb as unknown as Database;
    ({ app } = createApp(db, config));
    testEmail = `integration-${Date.now()}@example.test`;
  }, 60_000);

  afterAll(async () => {
    if (pool) {
      try {
        if (testEmail) await pool.query('delete from users where email = $1', [testEmail]);
      } finally {
        await pool.end();
      }
    }
  });

  it('connects, migrates, authenticates, transfers tabs, manages workspaces and records analytics', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');

    const registered = await request(app).post('/api/auth/register').send({
      name: 'Postgres Integration',
      email: testEmail,
      password: 'integration-password-42',
    });
    expect(registered.status).toBe(201);
    const auth = { Authorization: `Bearer ${registered.body.token as string}` };

    const login = await request(app).post('/api/auth/login').send({ email: testEmail, password: 'integration-password-42' });
    expect(login.status).toBe(200);

    const device = await request(app).post('/api/devices').set(auth).send({
      deviceName: 'Integration Chromium',
      profileLabel: 'Postgres test context',
    });
    expect(device.status).toBe(201);

    const tab = { title: 'PostgreSQL docs', url: 'https://www.postgresql.org/docs/', position: 0 };
    const createdTransfer = await request(app).post('/api/transfers').set(auth).send({
      deviceId: device.body.device.id,
      expiresInMinutes: 15,
      tabs: [tab],
    });
    expect(createdTransfer.status).toBe(201);
    const code = createdTransfer.body.transfer.code as string;
    const preview = await request(app).post('/api/transfers/lookup').set(auth).send({ code });
    expect(preview.status).toBe(200);
    const claimed = await request(app)
      .post(`/api/transfers/${createdTransfer.body.transfer.id}/claim`)
      .set(auth)
      .send({ code, deviceId: device.body.device.id, tabIds: [preview.body.preview.tabs[0].id] });
    expect(claimed.status).toBe(200);
    expect(claimed.body.claim.tabs[0].url).toBe(tab.url);

    const createdWorkspace = await request(app).post('/api/workspaces').set(auth).send({ name: 'Integration', tabs: [tab] });
    expect(createdWorkspace.status).toBe(201);
    const workspaceId = createdWorkspace.body.workspace.id as string;
    expect((await request(app).get(`/api/workspaces/${workspaceId}`).set(auth)).body.workspace.tabs[0].url).toBe(tab.url);
    const updatedWorkspace = await request(app)
      .put(`/api/workspaces/${workspaceId}`)
      .set(auth)
      .send({ name: 'Integration updated', tabs: [{ ...tab, title: 'Updated docs' }] });
    expect(updatedWorkspace.body.workspace.name).toBe('Integration updated');
    expect((await request(app).delete(`/api/workspaces/${workspaceId}`).set(auth)).status).toBe(204);

    const recorded = await request(app).post('/api/analytics/events').set(auth).send({
      events: [{ eventType: 'tab_paused', timestamp: new Date().toISOString(), metadata: { source: 'postgres-integration' } }],
    });
    expect(recorded.status).toBe(201);
    expect(recorded.body.accepted).toBe(1);
    const analytics = await request(app).get('/api/analytics').set(auth);
    expect(analytics.body.summary.eventsByType.tab_paused).toBe(1);
    const history = await request(app).get('/api/analytics/history?days=30').set(auth);
    expect(history.body.items.some((point: { eventType: string }) => point.eventType === 'tab_paused')).toBe(true);

    const userId = registered.body.user.id as string;
    await expect(
      db.insert(devices).values({ userId: '00000000-0000-4000-8000-000000000000', deviceName: 'invalid', profileLabel: 'invalid' }),
    ).rejects.toThrow();

    await expect(
      db.insert(transferSessions).values({
        senderUserId: userId,
        shareCodeHash: 'f'.repeat(64),
        status: 'invalid',
        tabCount: 1,
        expiresAt: new Date(Date.now() + 60_000),
      }),
    ).rejects.toThrow();

    const rollbackName = `rollback-${Date.now()}`;
    await expect(
      db.transaction(async (tx) => {
        const [workspace] = await tx.insert(workspaces).values({ userId, name: rollbackName }).returning();
        await tx.insert(workspaceTabs).values([
          { workspaceId: workspace!.id, title: 'One', url: 'https://one.example', position: 0 },
          { workspaceId: workspace!.id, title: 'Two', url: 'https://two.example', position: 0 },
        ]);
      }),
    ).rejects.toThrow();
    const [remaining] = await db.select({ n: count() }).from(workspaces).where(and(eq(workspaces.userId, userId), eq(workspaces.name, rollbackName)));
    expect(Number(remaining?.n ?? 0)).toBe(0);

    const [persistedUser] = await db.select().from(users).where(eq(users.email, testEmail));
    expect(persistedUser?.id).toBe(userId);
  });
});
