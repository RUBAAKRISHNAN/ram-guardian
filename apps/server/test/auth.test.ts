import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, signUp } from './helpers.js';

let app: Awaited<ReturnType<typeof createTestApp>>['app'];
let db: Awaited<ReturnType<typeof createTestApp>>['db'];

beforeAll(async () => {
  ({ app, db } = await createTestApp());
});

describe('authentication', () => {
  it('registers, returns a token and sets an HTTP-only cookie', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'Ada', email: 'ADA@example.com', password: 'longpassword1' });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ name: 'Ada', email: 'ada@example.com' });
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/rg_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
  });

  it('stores only a bcrypt hash and a token hash', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'Bob', email: 'bob@example.com', password: 'longpassword1' });
    const users = await db.query.users.findMany();
    const bob = users.find((u) => u.email === 'bob@example.com')!;
    expect(bob.passwordHash).toMatch(/^\$2[aby]\$/);
    const sessions = await db.query.sessions.findMany();
    expect(sessions.some((s) => s.tokenHash === res.body.token)).toBe(false);
  });

  it('rejects duplicate emails and weak passwords', async () => {
    const dup = await request(app).post('/api/auth/register').send({ name: 'A', email: 'ada@example.com', password: 'longpassword1' });
    expect(dup.status).toBe(409);
    const weak = await request(app).post('/api/auth/register').send({ name: 'A', email: 'new@example.com', password: 'short' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('validation_error');
  });

  it('logs in with correct credentials only', async () => {
    const ok = await request(app).post('/api/auth/login').send({ email: 'ada@example.com', password: 'longpassword1' });
    expect(ok.status).toBe(200);
    const bad = await request(app).post('/api/auth/login').send({ email: 'ada@example.com', password: 'wrongpassword1' });
    expect(bad.status).toBe(401);
    const unknown = await request(app).post('/api/auth/login').send({ email: 'nobody@example.com', password: 'whatever1234' });
    expect(unknown.status).toBe(401);
    expect(unknown.body.error.message).toBe(bad.body.error.message);
  });

  it('protects /users/me and supports cookie auth', async () => {
    expect((await request(app).get('/api/users/me')).status).toBe(401);
    expect((await request(app).get('/api/users/me').set('Authorization', 'Bearer nope')).status).toBe(401);
    const login = await request(app).post('/api/auth/login').send({ email: 'ada@example.com', password: 'longpassword1' });
    const viaCookie = await request(app).get('/api/users/me').set('Cookie', `rg_session=${login.body.token}`);
    expect(viaCookie.status).toBe(200);
    expect(viaCookie.body.user.email).toBe('ada@example.com');
  });

  it('logout invalidates the session', async () => {
    const { auth } = await signUp(app, 'Logout');
    expect((await request(app).get('/api/users/me').set(auth)).status).toBe(200);
    expect((await request(app).post('/api/auth/logout').set(auth)).status).toBe(204);
    expect((await request(app).get('/api/users/me').set(auth)).status).toBe(401);
  });

  it('rejects malformed JSON with 400', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
  });
});

describe('devices', () => {
  it('registers, reuses, lists and deletes only own devices', async () => {
    const a = await signUp(app, 'DevA');
    const b = await signUp(app, 'DevB');
    const again = await request(app).post('/api/devices').set(a.auth).send({ deviceName: 'Chrome on Windows', profileLabel: 'DevA profile' });
    expect(again.status).toBe(200);
    expect(again.body.device.id).toBe(a.deviceId);
    const list = await request(app).get('/api/devices').set(a.auth);
    expect(list.body.items).toHaveLength(1);
    expect((await request(app).delete(`/api/devices/${a.deviceId}`).set(b.auth)).status).toBe(404);
    expect((await request(app).delete(`/api/devices/${a.deviceId}`).set(a.auth)).status).toBe(204);
  });
});

describe('cors', () => {
  it('allows configured extension origin only', async () => {
    const ok = await request(app).options('/api/health').set('Origin', 'chrome-extension://abcdefghijklmnop').set('Access-Control-Request-Method', 'GET');
    expect(ok.headers['access-control-allow-origin']).toBe('chrome-extension://abcdefghijklmnop');
    const evil = await request(app).options('/api/health').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'GET');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });
});
