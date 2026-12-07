import { eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../src/database/client.js';
import { devices, sessions, sharedTabs, transferSessions, users, workspaces, workspaceTabs } from '../src/database/schema.js';
import { createTestDb } from './helpers.js';

let db: Database;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];

beforeAll(async () => {
  ({ db, client } = await createTestDb());
});

async function makeUser(email: string) {
  const [u] = await db.insert(users).values({ name: 'n', email, passwordHash: 'x' }).returning();
  return u!;
}

describe('database', () => {
  it('migrations created every table', async () => {
    const res = await client.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema = 'public' order by table_name",
    );
    expect(res.rows.map((r) => r.table_name)).toEqual([
      'devices',
      'optimization_events',
      'sessions',
      'shared_tabs',
      'transfer_sessions',
      'users',
      'workspace_tabs',
      'workspaces',
    ]);
    const applied = await client.query<{ n: number }>('select count(*)::int as n from drizzle.__drizzle_migrations');
    expect(applied.rows[0]!.n).toBeGreaterThanOrEqual(1);
  });

  it('enforces foreign keys', async () => {
    await expect(db.insert(devices).values({ userId: '00000000-0000-4000-8000-000000000000', deviceName: 'd', profileLabel: 'p' })).rejects.toThrow();
    await expect(db.insert(workspaceTabs).values({ workspaceId: '00000000-0000-4000-8000-000000000000', title: 't', url: 'https://a.com', position: 0 })).rejects.toThrow();
  });

  it('cascades user deletion to owned rows and nulls receiver references', async () => {
    const sender = await makeUser('cascade-s@example.com');
    const receiver = await makeUser('cascade-r@example.com');
    const [dev] = await db.insert(devices).values({ userId: sender.id, deviceName: 'd', profileLabel: 'p' }).returning();
    const [ws] = await db.insert(workspaces).values({ userId: sender.id, name: 'w' }).returning();
    await db.insert(workspaceTabs).values({ workspaceId: ws!.id, title: 't', url: 'https://a.com', position: 0 });
    await db.insert(sessions).values({ userId: sender.id, tokenHash: 'a'.repeat(64), expiresAt: new Date(Date.now() + 1000) });
    const [tr] = await db
      .insert(transferSessions)
      .values({ senderUserId: receiver.id, receiverUserId: sender.id, shareCodeHash: 'b'.repeat(64), tabCount: 1, expiresAt: new Date() })
      .returning();
    await db.insert(sharedTabs).values({ transferId: tr!.id, title: 't', url: 'https://a.com', position: 0 });

    await db.delete(users).where(eq(users.id, sender.id));
    expect(await db.select().from(devices).where(eq(devices.id, dev!.id))).toHaveLength(0);
    expect(await db.select().from(workspaceTabs).where(eq(workspaceTabs.workspaceId, ws!.id))).toHaveLength(0);
    expect(await db.select().from(sessions).where(eq(sessions.userId, sender.id))).toHaveLength(0);
    const [kept] = await db.select().from(transferSessions).where(eq(transferSessions.id, tr!.id));
    expect(kept!.receiverUserId).toBeNull();
  });

  it('enforces check and unique constraints', async () => {
    const u = await makeUser('checks@example.com');
    const base = { senderUserId: u.id, tabCount: 1, expiresAt: new Date() };
    await expect(db.insert(transferSessions).values({ ...base, shareCodeHash: 'c'.repeat(64), status: 'bogus' })).rejects.toThrow();
    await expect(db.insert(transferSessions).values({ ...base, shareCodeHash: 'd'.repeat(64), tabCount: 0 })).rejects.toThrow();
    await db.insert(transferSessions).values({ ...base, shareCodeHash: 'e'.repeat(64) });
    await expect(db.insert(transferSessions).values({ ...base, shareCodeHash: 'e'.repeat(64) })).rejects.toThrow();
    await expect(db.insert(users).values({ name: 'dup', email: 'checks@example.com', passwordHash: 'x' })).rejects.toThrow();
  });

  it('rolls back transactions on failure', async () => {
    const u = await makeUser('tx@example.com');
    await expect(
      db.transaction(async (tx) => {
        const [ws] = await tx.insert(workspaces).values({ userId: u.id, name: 'tx' }).returning();
        await tx.insert(workspaceTabs).values({ workspaceId: ws!.id, title: 't', url: 'https://a.com', position: 0 });
        // Duplicate position violates the unique index and aborts the transaction.
        await tx.insert(workspaceTabs).values({ workspaceId: ws!.id, title: 't', url: 'https://b.com', position: 0 });
      }),
    ).rejects.toThrow();
    expect(await db.select().from(workspaces).where(eq(workspaces.userId, u.id))).toHaveLength(0);
  });

  it('has indexes for the hot query paths', async () => {
    const res = await client.query<{ indexname: string }>("select indexname from pg_indexes where schemaname = 'public'");
    const names = res.rows.map((r) => r.indexname);
    for (const idx of ['transfers_sender_idx', 'transfers_receiver_idx', 'transfers_status_expires_idx', 'workspaces_user_idx', 'optimization_events_user_time_idx']) {
      expect(names).toContain(idx);
    }
    const count = await db.execute(sql`select 1 as one`);
    expect(count).toBeTruthy();
  });
});
