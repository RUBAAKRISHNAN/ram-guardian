import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, sampleTabs, signUp } from './helpers.js';

type Ctx = Awaited<ReturnType<typeof createTestApp>>;
let app: Ctx['app'];
let owner: Awaited<ReturnType<typeof signUp>>;
let other: Awaited<ReturnType<typeof signUp>>;

beforeAll(async () => {
  ({ app } = await createTestApp());
  owner = await signUp(app, 'Owner');
  other = await signUp(app, 'Other');
});

const grouped = [
  { title: 'Course', url: 'https://college.example.edu/course', position: 0, groupName: 'Semester', groupColor: 'blue', pinned: false },
  { title: 'Mail', url: 'https://mail.example.com', position: 1, pinned: true },
];

describe('workspaces', () => {
  it('creates and retrieves a workspace with order, groups and pinned state', async () => {
    const res = await request(app).post('/api/workspaces').set(owner.auth).send({ name: 'College', tabs: grouped });
    expect(res.status).toBe(201);
    const ws = res.body.workspace;
    expect(ws.name).toBe('College');
    expect(ws.tabs.map((t: { url: string }) => t.url)).toEqual(grouped.map((t) => t.url));
    expect(ws.tabs[0]).toMatchObject({ groupName: 'Semester', groupColor: 'blue', position: 0 });
    expect(ws.tabs[1]).toMatchObject({ pinned: true, position: 1 });
    const get = await request(app).get(`/api/workspaces/${ws.id}`).set(owner.auth);
    expect(get.body.workspace).toEqual(ws);
  });

  it('lists workspaces with tab counts', async () => {
    await request(app).post('/api/workspaces').set(owner.auth).send({ name: 'Development', tabs: sampleTabs });
    const list = await request(app).get('/api/workspaces').set(owner.auth);
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(2);
    const dev = list.body.items.find((w: { name: string }) => w.name === 'Development');
    expect(dev.tabCount).toBe(3);
  });

  it('edits name and replaces tabs atomically', async () => {
    const created = (await request(app).post('/api/workspaces').set(owner.auth).send({ name: 'Research', tabs: sampleTabs })).body.workspace;
    const upd = await request(app)
      .put(`/api/workspaces/${created.id}`)
      .set(owner.auth)
      .send({ name: 'Job Search', tabs: [{ title: 'Jobs', url: 'https://jobs.example.com', position: 0 }] });
    expect(upd.status).toBe(200);
    expect(upd.body.workspace.name).toBe('Job Search');
    expect(upd.body.workspace.tabs).toHaveLength(1);
    expect(new Date(upd.body.workspace.updatedAt).getTime()).toBeGreaterThanOrEqual(new Date(created.updatedAt).getTime());
  });

  it('rejects invalid input without partial writes', async () => {
    const before = (await request(app).get('/api/workspaces').set(owner.auth)).body.total;
    const bad = await request(app)
      .post('/api/workspaces')
      .set(owner.auth)
      .send({ name: 'Bad', tabs: [{ title: 'ok', url: 'https://ok.com', position: 0 }, { title: 'x', url: 'javascript:void(0)', position: 1 }] });
    expect(bad.status).toBe(400);
    expect((await request(app).get('/api/workspaces').set(owner.auth)).body.total).toBe(before);
    expect((await request(app).post('/api/workspaces').set(owner.auth).send({ name: '', tabs: [] })).status).toBe(400);
  });

  it("isolates users' workspaces", async () => {
    const ws = (await request(app).post('/api/workspaces').set(owner.auth).send({ name: 'Private', tabs: sampleTabs })).body.workspace;
    expect((await request(app).get(`/api/workspaces/${ws.id}`).set(other.auth)).status).toBe(404);
    expect((await request(app).put(`/api/workspaces/${ws.id}`).set(other.auth).send({ name: 'Mine', tabs: [] })).status).toBe(404);
    expect((await request(app).delete(`/api/workspaces/${ws.id}`).set(other.auth)).status).toBe(404);
    expect((await request(app).get('/api/workspaces').set(other.auth)).body.total).toBe(0);
  });

  it('deletes a workspace and its tabs', async () => {
    const ws = (await request(app).post('/api/workspaces').set(owner.auth).send({ name: 'Entertainment', tabs: sampleTabs })).body.workspace;
    expect((await request(app).delete(`/api/workspaces/${ws.id}`).set(owner.auth)).status).toBe(204);
    expect((await request(app).get(`/api/workspaces/${ws.id}`).set(owner.auth)).status).toBe(404);
  });

  it('restoration data round-trips exactly (what the extension reopens)', async () => {
    const ws = (await request(app).post('/api/workspaces').set(owner.auth).send({ name: 'Restore', tabs: grouped })).body.workspace;
    const fetched = (await request(app).get(`/api/workspaces/${ws.id}`).set(owner.auth)).body.workspace;
    const restored = fetched.tabs.map(({ title, url, position, groupName, pinned }: Record<string, unknown>) => ({ title, url, position, groupName, pinned }));
    expect(restored).toEqual([
      { title: 'Course', url: grouped[0]!.url, position: 0, groupName: 'Semester', pinned: false },
      { title: 'Mail', url: grouped[1]!.url, position: 1, groupName: null, pinned: true },
    ]);
  });

  it('a workspace can be shared through a transfer and received by another account', async () => {
    const ws = (await request(app).post('/api/workspaces').set(owner.auth).send({ name: 'Shared', tabs: sampleTabs })).body.workspace;
    const t = await request(app)
      .post('/api/transfers')
      .set(owner.auth)
      .send({ deviceId: owner.deviceId, expiresInMinutes: 60, tabs: ws.tabs.map(({ title, url, position }: Record<string, unknown>) => ({ title, url, position })) });
    expect(t.status).toBe(201);
    const preview = await request(app).post('/api/transfers/lookup').set(other.auth).send({ code: t.body.transfer.code });
    const ids = preview.body.preview.tabs.map((x: { id: string }) => x.id);
    const claim = await request(app)
      .post(`/api/transfers/${t.body.transfer.id}/claim`)
      .set(other.auth)
      .send({ code: t.body.transfer.code, deviceId: other.deviceId, tabIds: ids });
    expect(claim.status).toBe(200);
    expect(claim.body.claim.tabs).toHaveLength(3);
  });
});
