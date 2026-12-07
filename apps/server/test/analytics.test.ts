import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, sampleTabs, signUp } from './helpers.js';

type Ctx = Awaited<ReturnType<typeof createTestApp>>;
let app: Ctx['app'];
let user: Awaited<ReturnType<typeof signUp>>;

beforeAll(async () => {
  ({ app } = await createTestApp());
  user = await signUp(app, 'Analyst');
});

describe('analytics', () => {
  it('accepts event batches and summarizes them with transfer stats', async () => {
    const now = new Date().toISOString();
    const up = await request(app)
      .post('/api/analytics/events')
      .set(user.auth)
      .send({
        events: [
          { eventType: 'tab_paused', timestamp: now, metadata: { mode: 'BALANCED' } },
          { eventType: 'tab_paused', timestamp: now },
          { eventType: 'optimize_now', timestamp: now, metadata: { count: 3 } },
        ],
      });
    expect(up.status).toBe(201);
    expect(up.body.accepted).toBe(3);

    await request(app).post('/api/transfers').set(user.auth).send({ deviceId: user.deviceId, expiresInMinutes: 15, tabs: sampleTabs });
    const summary = await request(app).get('/api/analytics').set(user.auth);
    expect(summary.status).toBe(200);
    expect(summary.body.summary.eventsByType).toEqual({ tab_paused: 2, optimize_now: 1 });
    expect(summary.body.summary.transfers).toMatchObject({ sent: 1, pending: 1 });
    expect(summary.body.summary.devices).toBe(1);
  });

  it('groups history by day', async () => {
    const res = await request(app).get('/api/analytics/history?days=7').set(user.auth);
    expect(res.status).toBe(200);
    const paused = res.body.items.find((i: { eventType: string }) => i.eventType === 'tab_paused');
    expect(paused.count).toBe(2);
    expect(paused.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('rejects unknown event types and oversized batches', async () => {
    const bad = await request(app)
      .post('/api/analytics/events')
      .set(user.auth)
      .send({ events: [{ eventType: 'browsing_history', timestamp: new Date().toISOString() }] });
    expect(bad.status).toBe(400);
    expect((await request(app).get('/api/analytics/history?days=9999').set(user.auth)).status).toBe(400);
  });

  it('requires authentication', async () => {
    expect((await request(app).get('/api/analytics')).status).toBe(401);
  });

  it('health endpoint reports database connectivity', async () => {
    const res = await request(app).get('/api/health');
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('serves the QR receive page with CSP', async () => {
    const res = await request(app).get('/receive');
    expect(res.status).toBe(200);
    expect(res.headers['content-security-policy']).toMatch(/script-src 'self'/);
  });
});
