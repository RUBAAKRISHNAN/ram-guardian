import { canonicalizeShareCode } from '@ram-guardian/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { sharedTabs, transferSessions } from '../src/database/schema.js';
import { createTestApp, sampleTabs, signUp } from './helpers.js';

type Ctx = Awaited<ReturnType<typeof createTestApp>>;
let app: Ctx['app'];
let db: Ctx['db'];
let services: Ctx['services'];
let sender: Awaited<ReturnType<typeof signUp>>;
let receiver: Awaited<ReturnType<typeof signUp>>;
let stranger: Awaited<ReturnType<typeof signUp>>;

beforeAll(async () => {
  ({ app, db, services } = await createTestApp());
  sender = await signUp(app, 'Sender');
  receiver = await signUp(app, 'Receiver');
  stranger = await signUp(app, 'Stranger');
});

async function createTransfer(tabs = sampleTabs, expiresInMinutes = 15) {
  const res = await request(app).post('/api/transfers').set(sender.auth).send({ deviceId: sender.deviceId, expiresInMinutes, tabs });
  expect(res.status).toBe(201);
  return res.body.transfer as { id: string; code: string; tabCount: number; status: string };
}

async function lookup(code: string, who = receiver) {
  return request(app).post('/api/transfers/lookup').set(who.auth).send({ code });
}

async function claim(id: string, code: string, tabIds: string[], who = receiver) {
  return request(app).post(`/api/transfers/${id}/claim`).set(who.auth).send({ code, deviceId: who.deviceId, tabIds });
}

describe('transfer creation', () => {
  it('creates a pending transfer with a 10-character code and stores only its hash', async () => {
    const t = await createTransfer();
    expect(t.code).toMatch(/^[0-9A-HJKMNP-TV-Z]{10}$/);
    expect(t.status).toBe('pending');
    expect(t.tabCount).toBe(3);
    const [row] = await db.select().from(transferSessions).where(eq(transferSessions.id, t.id));
    expect(row!.shareCodeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row!.shareCodeHash).not.toContain(t.code);
  });

  it('rejects unsafe URLs', async () => {
    for (const url of ['javascript:alert(1)', 'data:text/html,hi', 'file:///c:/x', 'chrome://settings', 'https://user:pw@x.com']) {
      const res = await request(app)
        .post('/api/transfers')
        .set(sender.auth)
        .send({ deviceId: sender.deviceId, expiresInMinutes: 15, tabs: [{ title: 'x', url, position: 0 }] });
      expect(res.status, url).toBe(400);
    }
  });

  it('rejects unsupported expirations and empty tab lists', async () => {
    const base = { deviceId: sender.deviceId, tabs: sampleTabs };
    expect((await request(app).post('/api/transfers').set(sender.auth).send({ ...base, expiresInMinutes: 7 })).status).toBe(400);
    expect((await request(app).post('/api/transfers').set(sender.auth).send({ ...base, expiresInMinutes: 15, tabs: [] })).status).toBe(400);
  });

  it('does not trust device ids from other accounts', async () => {
    const res = await request(app).post('/api/transfers').set(sender.auth).send({ deviceId: receiver.deviceId, expiresInMinutes: 15, tabs: sampleTabs });
    expect(res.status).toBe(403);
  });

  it('requires authentication', async () => {
    expect((await request(app).post('/api/transfers').send({})).status).toBe(401);
  });
});

describe('preview and claim', () => {
  it('rejects malformed and unknown codes', async () => {
    expect((await lookup('!!')).status).toBe(400);
    expect((await lookup('ZZZZZ-ZZZZZ')).status).toBe(404);
  });

  it('previews then claims selected tabs once', async () => {
    const t = await createTransfer();
    const preview = await lookup(t.code.toLowerCase().replace(/^(.{5})/, '$1-'));
    expect(preview.status).toBe(200);
    expect(preview.body.preview.senderName).toBe('Sender');
    expect(preview.body.preview.tabs.map((x: { url: string }) => x.url)).toEqual(sampleTabs.map((x) => x.url));

    const chosen = preview.body.preview.tabs.slice(0, 2).map((x: { id: string }) => x.id);
    const res = await claim(t.id, t.code, chosen);
    expect(res.status).toBe(200);
    expect(res.body.claim.tabs).toEqual([
      { title: 'Docs', url: sampleTabs[0]!.url, position: 0 },
      { title: 'Repo', url: sampleTabs[1]!.url, position: 1 },
    ]);

    const again = await claim(t.id, t.code, chosen);
    expect(again.status).toBe(409);
    expect((await lookup(t.code)).status).toBe(409);
  });

  it('only one of several concurrent claims succeeds', async () => {
    const t = await createTransfer();
    const ids = (await lookup(t.code)).body.preview.tabs.map((x: { id: string }) => x.id);
    const results = await Promise.all([claim(t.id, t.code, ids), claim(t.id, t.code, ids), claim(t.id, t.code, ids, stranger)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
  });

  it('does not let a concurrent revoke overwrite a successful claim', async () => {
    const t = await createTransfer();
    const ids = (await lookup(t.code)).body.preview.tabs.map((x: { id: string }) => x.id);
    const [claimed, revoked] = await Promise.all([
      claim(t.id, t.code, ids),
      request(app).delete(`/api/transfers/${t.id}`).set(sender.auth),
    ]);
    const [row] = await db.select().from(transferSessions).where(eq(transferSessions.id, t.id));

    if (claimed.status === 200) {
      expect(revoked.status).toBe(409);
      expect(row!.status).toBe('claimed');
      expect(await db.select().from(sharedTabs).where(eq(sharedTabs.transferId, t.id))).toHaveLength(3);
    } else {
      expect(claimed.status).toBe(410);
      expect(revoked.status).toBe(204);
      expect(row!.status).toBe('revoked');
      expect(await db.select().from(sharedTabs).where(eq(sharedTabs.transferId, t.id))).toHaveLength(0);
    }
  });

  it('a wrong code for a real transfer id is rejected', async () => {
    const t = await createTransfer();
    const ids = (await lookup(t.code)).body.preview.tabs.map((x: { id: string }) => x.id);
    const wrong = canonicalizeShareCode(t.code) === '0000000000' ? '1111111111' : '0000000000';
    expect((await claim(t.id, wrong, ids)).status).toBe(404);
    expect((await claim(t.id, t.code, ids)).status).toBe(200);
  });

  it('rolls back when no selected tab belongs to the transfer, keeping the code usable', async () => {
    const t = await createTransfer();
    const res = await claim(t.id, t.code, ['00000000-0000-4000-8000-000000000000']);
    expect(res.status).toBe(400);
    const [row] = await db.select().from(transferSessions).where(eq(transferSessions.id, t.id));
    expect(row!.status).toBe('pending');
    expect((await lookup(t.code)).status).toBe(200);
  });

  it('rejects claims with a device owned by someone else', async () => {
    const t = await createTransfer();
    const ids = (await lookup(t.code)).body.preview.tabs.map((x: { id: string }) => x.id);
    const res = await request(app).post(`/api/transfers/${t.id}/claim`).set(receiver.auth).send({ code: t.code, deviceId: sender.deviceId, tabIds: ids });
    expect(res.status).toBe(403);
  });

  it('expired transfers cannot be previewed or claimed', async () => {
    const t = await createTransfer();
    const ids = (await lookup(t.code)).body.preview.tabs.map((x: { id: string }) => x.id);
    await db.update(transferSessions).set({ expiresAt: sql`now() - interval '1 minute'` }).where(eq(transferSessions.id, t.id));
    expect((await lookup(t.code)).status).toBe(410);
    const res = await claim(t.id, t.code, ids);
    expect(res.status).toBe(410);
    expect(res.body.error.code).toBe('expired');
  });
});

describe('authorization, revoke and history', () => {
  it('hides transfers from unrelated users', async () => {
    const t = await createTransfer();
    expect((await request(app).get(`/api/transfers/${t.id}`).set(sender.auth)).status).toBe(200);
    expect((await request(app).get(`/api/transfers/${t.id}`).set(stranger.auth)).status).toBe(404);
    expect((await request(app).delete(`/api/transfers/${t.id}`).set(stranger.auth)).status).toBe(404);
    expect((await request(app).get('/api/transfers/not-a-uuid').set(sender.auth)).status).toBe(400);
  });

  it('sender can revoke a pending transfer; URLs are deleted immediately', async () => {
    const t = await createTransfer();
    expect((await request(app).delete(`/api/transfers/${t.id}`).set(sender.auth)).status).toBe(204);
    expect(await db.select().from(sharedTabs).where(eq(sharedTabs.transferId, t.id))).toHaveLength(0);
    const res = await lookup(t.code);
    expect(res.status).toBe(410);
    expect(res.body.error.code).toBe('revoked');
    expect((await request(app).delete(`/api/transfers/${t.id}`).set(sender.auth)).status).toBe(409);
  });

  it('lists sent and received transfers with pagination', async () => {
    const t = await createTransfer();
    const ids = (await lookup(t.code)).body.preview.tabs.map((x: { id: string }) => x.id);
    await claim(t.id, t.code, ids);
    const sent = await request(app).get('/api/transfers?page=1&pageSize=2').set(sender.auth);
    expect(sent.status).toBe(200);
    expect(sent.body.items).toHaveLength(2);
    expect(sent.body.total).toBeGreaterThan(2);
    expect(sent.body.items[0]).toMatchObject({ id: t.id, direction: 'sent', status: 'claimed', receiverDeviceName: 'Receiver profile' });
    const received = await request(app).get('/api/transfers').set(receiver.auth);
    expect(received.body.items.find((x: { id: string }) => x.id === t.id).direction).toBe('received');
    expect((await request(app).get(`/api/transfers/${t.id}`).set(receiver.auth)).status).toBe(200);
  });

  it('maintenance expires abandoned sessions and purges old URLs', async () => {
    const t = await createTransfer();
    await db.update(transferSessions).set({ expiresAt: sql`now() - interval '8 days'` }).where(eq(transferSessions.id, t.id));
    const r1 = await services.transfers.maintenance();
    expect(r1.expired).toBeGreaterThanOrEqual(1);
    const r2 = await services.transfers.maintenance();
    expect(r2.purged).toBeGreaterThanOrEqual(0);
    expect(await db.select().from(sharedTabs).where(eq(sharedTabs.transferId, t.id))).toHaveLength(0);
    const [row] = await db.select().from(transferSessions).where(eq(transferSessions.id, t.id));
    expect(row!.status).toBe('expired');
  });
});

describe('rate limiting', () => {
  it('limits code attempts per user', async () => {
    const limited = await createTestApp({ RATE_LIMIT_ENABLED: true });
    const user = await signUp(limited.app, 'Limited');
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      statuses.push((await request(limited.app).post('/api/transfers/lookup').set(user.auth).send({ code: 'ZZZZZZZZZZ' })).status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 404)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});
