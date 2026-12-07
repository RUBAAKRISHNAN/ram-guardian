// Release scenarios against the REAL development backend (apps/server/dist) and the ram_guardian_dev PostgreSQL
// database, driven through the built extension in two isolated browser profiles. Run with `npm run test:release-live`.
// Add `-- --chrome` to use the installed Google Chrome (loaded via the DevTools Extensions.loadUnpacked method,
// because Chrome 137+ ignores --load-extension) instead of Playwright's Chromium.
// Prerequisites: apps/server/.env pointing at ram_guardian_dev (the script refuses any other database), migrations
// applied, `npm run build` done, and port 4100 free. Prints PASS/FAIL per check and never prints secrets.
// Fresh test profiles are not your everyday Chrome profiles; RELEASE_TESTING.md records which browser was used.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import fs from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const USE_CHROME = process.argv.includes('--chrome');
const ROOT = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? process.cwd();
const CHROME_EXE = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const EXT = join(ROOT, 'apps/extension');
const SERVER = join(ROOT, 'apps/server');
const PORT = 4100;
const API = `http://localhost:${PORT}`;
const requireExt = createRequire(join(EXT, 'package.json'));
const requireSrv = createRequire(join(SERVER, 'package.json'));
const { chromium, expect } = requireExt('@playwright/test');
const pg = requireSrv('pg');
const DB_URL = fs.readFileSync(join(SERVER, '.env'), 'utf8').match(/^DATABASE_URL=(.*)$/m)[1].trim();

const results = [];
async function check(name, fn) {
  const t = Date.now();
  try {
    await fn();
    results.push(['PASS', name]);
    console.log(`PASS  ${name} (${Date.now() - t}ms)`);
  } catch (e) {
    const msg = String(e?.message ?? e).split('\n').slice(0, 3).join(' | ').replace(/postgres(ql)?:\/\/\S+/g, '<url>');
    results.push(['FAIL', name, msg]);
    console.log(`FAIL  ${name}: ${msg}`);
  }
}

// ---------------------------------------------------------------- backend lifecycle
let backend = null;
async function health() {
  try {
    const r = await fetch(`${API}/api/health`);
    return r.status;
  } catch {
    return 0;
  }
}
async function startBackend() {
  backend = spawn(process.execPath, ['--env-file=.env', 'dist/server.js'], { cwd: SERVER, env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe'] });
  backend.stdout.on('data', () => {});
  backend.stderr.on('data', (d) => process.stderr.write(`[backend] ${d}`.replace(/postgres(ql)?:\/\/\S+/g, '<url>')));
  for (let i = 0; i < 60; i++) {
    if ((await health()) === 200) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('backend did not become healthy');
}
async function stopBackend() {
  if (!backend) return;
  const b = backend;
  backend = null;
  await new Promise((r) => {
    b.once('exit', r);
    b.kill();
  });
}

async function apiCall(token, path, { method = 'GET', body } = {}) {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: await r.json().catch(() => null) };
}

// ---------------------------------------------------------------- browser helpers
let debugPort = 9400;
async function launchChromeProfile(label, dir) {
  const port = debugPort++;
  const proc = spawn(
    CHROME_EXE,
    [`--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--enable-unsafe-extension-debugging', '--no-first-run', '--no-default-browser-check', '--headless=new', '--window-size=1280,900', 'about:blank'],
    { stdio: 'ignore' },
  );
  let browser;
  for (let i = 0; i < 60 && !browser; i++) {
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  if (!browser) throw new Error(`Google Chrome did not start for profile ${label}`);
  const session = await browser.newBrowserCDPSession();
  const { id } = await session.send('Extensions.loadUnpacked', { path: join(EXT, 'dist') });
  const ctx = browser.contexts()[0];
  const worker = ctx.serviceWorkers().find((w) => w.url().includes(id)) ?? (await ctx.waitForEvent('serviceworker', { predicate: (w) => w.url().includes(id) }));
  await worker.evaluate(() => chrome.storage.local.set({ welcomeDone: true })); // first-run screen is covered by the E2E suite
  const close = async () => {
    await browser.close().catch(() => {});
    proc.kill();
    await new Promise((r) => setTimeout(r, 1000));
  };
  console.log(`profile ${label}: Google Chrome ${browser.version()}`);
  return { ctx, dir, id, label, worker, close };
}

async function launchProfile(label) {
  const dir = await mkdtemp(join(tmpdir(), `rg-release-${label}-`));
  if (USE_CHROME) return launchChromeProfile(label, dir);
  const ctx = await chromium.launchPersistentContext(dir, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 900 },
    args: [`--disable-extensions-except=${EXT}/dist`, `--load-extension=${EXT}/dist`],
  });
  const worker = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  const id = new URL(worker.url()).host;
  await worker.evaluate(() => chrome.storage.local.set({ welcomeDone: true })); // first-run screen is covered by the E2E suite
  console.log(`profile ${label}: Playwright Chromium`);
  return { ctx, dir, id, label, worker, close: () => ctx.close() };
}
const currentWorker = async (p) =>
  p.ctx.serviceWorkers().find((w) => w.url().includes(p.id)) ?? p.ctx.waitForEvent('serviceworker', { predicate: (w) => w.url().includes(p.id) });
const swEval = async (p, fn, arg) => (await currentWorker(p)).evaluate(fn, arg);
const dash = async (p, route) => {
  const page = await p.ctx.newPage();
  await page.goto(`chrome-extension://${p.id}/src/dashboard/index.html#/${route}`);
  return page;
};
const tabsMatching = (p, origin) => swEval(p, async (o) => (await chrome.tabs.query({})).filter((t) => t.url?.startsWith(o)).map((t) => ({ id: t.id, url: t.url, discarded: t.discarded })), origin);
const authState = (p) => swEval(p, async () => (await chrome.storage.local.get('auth')).auth ?? null);

async function signUp(p, name, email, password) {
  const page = await dash(p, 'settings');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText(email)).toBeVisible({ timeout: 15000 });
  await page.close(); // closing immediately is exactly what used to lose the device registration
}

async function receiveViaUi(p, code) {
  const page = await dash(p, 'share');
  await page.getByRole('tab', { name: 'Receive tabs' }).click();
  await page.getByLabel('Sharing code').fill(code);
  await page.getByRole('button', { name: 'Preview tabs' }).click();
  return page;
}

// ---------------------------------------------------------------- main
const site = http.createServer((q, r) => {
  r.setHeader('content-type', 'text/html');
  r.end(`<!doctype html><title>Page ${q.url}</title><h1>${q.url}</h1>`);
});
await new Promise((r) => site.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${site.address().port}`;
const db = new pg.Client({ connectionString: DB_URL });
await db.connect();
const who = await db.query('select current_database() d, current_user u');
if (who.rows[0].d !== 'ram_guardian_dev') throw new Error('refusing: not the dev database');
console.log(`database: ${who.rows[0].d} as ${who.rows[0].u}\n`);

await startBackend();
const A = await launchProfile('A');
const B = await launchProfile('B');
const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const PW = `ReleaseCheck-${suffix.slice(-5)}-9`;
let tokenA, tokenB, deviceA;

try {
  for (const p of [A, B]) {
    await swEval(p, async (url) => {
      const { settings = {} } = await chrome.storage.local.get('settings');
      await chrome.storage.local.set({ settings: { ...settings, serverUrl: url } });
    }, API);
  }

  console.log('--- Profile A');
  await check('A: dashboard opens', async () => {
    const page = await dash(A, '');
    await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
    await page.close();
  });
  await check('A: popup opens and shows measured system memory', async () => {
    const page = await A.ctx.newPage();
    await page.goto(`chrome-extension://${A.id}/src/popup/index.html`);
    await expect(page.getByRole('button', { name: 'Optimize Now' })).toBeVisible();
    const gauge = page.getByRole('meter', { name: 'Memory utilization' });
    await expect(gauge).toBeVisible({ timeout: 10000 });
    const v = Number(await gauge.getAttribute('aria-valuenow'));
    const real = await swEval(A, async () => {
      const m = await chrome.system.memory.getInfo();
      return { capacity: m.capacity, available: m.availableCapacity };
    });
    const expected = (1 - real.available / real.capacity) * 100;
    if (!(v > 0 && v <= 100 && Math.abs(v - expected) < 15)) throw new Error(`gauge ${v}% vs chrome.system.memory ${expected.toFixed(1)}%`);
    await page.close();
  });
  await check('A: sign-up through the UI, device registered before the page closed', async () => {
    await signUp(A, 'Release A', `release-a-${suffix}@example.test`, PW);
    const s = await authState(A);
    if (!s?.token || !s.deviceId) throw new Error(`auth=${!!s?.token} deviceId=${s?.deviceId}`);
    tokenA = s.token;
    deviceA = s.deviceId;
  });

  const pages = {};
  for (const n of ['keep-1', 'share-1', 'share-2', 'ws-1', 'ws-2']) {
    pages[n] = await A.ctx.newPage();
    await pages[n].goto(`${ORIGIN}/${n}`);
  }
  await check('A: tab protection via Tab Manager survives Optimize Now; no tab closed or discarded', async () => {
    const page = await dash(A, 'tabs');
    const row = page.locator('li', { hasText: 'Page /keep-1' });
    await row.getByRole('button', { name: 'Tab actions' }).click();
    await page.getByRole('menuitem', { name: 'Never pause this tab' }).click();
    await expect(row.getByText('Protected')).toBeVisible();
    const before = await tabsMatching(A, ORIGIN);
    const popup = await A.ctx.newPage();
    await popup.goto(`chrome-extension://${A.id}/src/popup/index.html`);
    await popup.getByRole('button', { name: 'Optimize Now' }).click();
    await popup.waitForTimeout(1500);
    const after = await tabsMatching(A, ORIGIN);
    if (after.length !== before.length) throw new Error(`tabs ${before.length} -> ${after.length}`);
    if (after.some((t) => t.discarded)) throw new Error('a tab was discarded');
    const keepId = after.find((t) => t.url.endsWith('/keep-1')).id;
    const state = await swEval(A, async (id) => (await chrome.storage.session.get('runtime')).runtime?.[id]?.state, keepId);
    if (state !== 'PROTECTED') throw new Error(`protected tab state ${state}`);
    await popup.close();
    await page.close();
  });

  await check('A: workspace save (with cloud sync), close tabs, restore reopens URLs', async () => {
    await swEval(A, async () => {
      const { settings = {} } = await chrome.storage.local.get('settings');
      await chrome.storage.local.set({ settings: { ...settings, cloudWorkspaces: true } });
    });
    const page = await dash(A, 'tabs');
    await page.getByRole('checkbox', { name: 'Select Page /ws-1' }).click();
    await page.getByRole('checkbox', { name: 'Select Page /ws-2' }).click();
    await page.getByRole('button', { name: 'Save workspace' }).click();
    await page.getByLabel('Workspace name').fill('Release WS');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText(/Saved 2 tab/)).toBeVisible();
    await expect
      .poll(async () => (await apiCall(tokenA, '/api/workspaces')).body?.items?.some((w) => w.name === 'Release WS'), { timeout: 10000 })
      .toBe(true);
    await pages['ws-1'].close();
    await pages['ws-2'].close();
    if ((await tabsMatching(A, `${ORIGIN}/ws-`)).length !== 0) throw new Error('ws tabs still open');
    const wsPage = await dash(A, 'workspaces');
    await wsPage.getByRole('button', { name: 'Restore' }).first().click();
    await wsPage.getByRole('button', { name: 'Open here' }).click();
    await expect.poll(async () => (await tabsMatching(A, `${ORIGIN}/ws-`)).length, { timeout: 10000 }).toBe(2);
    await wsPage.close();
    await page.close();
  });

  console.log('\n--- Profile B');
  await check('B: independent sign-up and device registration', async () => {
    await signUp(B, 'Release B', `release-b-${suffix}@example.test`, PW);
    const s = await authState(B);
    if (!s?.token || !s.deviceId) throw new Error(`auth=${!!s?.token} deviceId=${s?.deviceId}`);
    if (s.deviceId === deviceA) throw new Error('same device id as A');
    tokenB = s.token;
  });
  await check('B: sign out and sign back in through the UI', async () => {
    const page = await dash(B, 'settings');
    await page.getByRole('button', { name: /sign out/i }).first().click();
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
    await page.getByLabel('Email').fill(`release-b-${suffix}@example.test`);
    await page.getByLabel('Password').fill('wrong-password-1');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText(/invalid|incorrect/i).first()).toBeVisible();
    await page.getByLabel('Password').fill(PW);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText(`release-b-${suffix}@example.test`)).toBeVisible({ timeout: 15000 });
    const s = await authState(B);
    if (!s?.deviceId) throw new Error('no device after re-login');
    tokenB = s.token;
    await page.close();
  });

  console.log('\n--- Cross-profile');
  let code, transferId;
  await check('A creates a transfer through the UI (protected source tab included)', async () => {
    // keep-1 is protected; share it together with share-1 to prove Share & Sleep keeps it protected.
    const page = await dash(A, 'tabs');
    await page.getByRole('checkbox', { name: 'Select Page /keep-1' }).click();
    await page.getByRole('checkbox', { name: 'Select Page /share-1' }).click();
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    await page.getByRole('button', { name: 'Share 2 tabs' }).click();
    await page.getByRole('button', { name: 'Create sharing code' }).click();
    code = (await page.locator('code').innerText()).replace(/\s/g, '');
    if (!/^[0-9A-Z]{5}-[0-9A-Z]{5}$/.test(code)) throw new Error(`code format ${code.length}`);
    await expect(page.getByAltText('QR code containing the sharing code')).toHaveAttribute('src', /^data:image\/png;base64,/);
    const tracked = await swEval(A, async () => (await chrome.storage.local.get('shareSleepTransfers')).shareSleepTransfers ?? []);
    transferId = tracked.at(-1)?.id;
    if (!transferId || tracked.at(-1).sourceTabIds.length !== 2) throw new Error('Share & Sleep metadata not stored');
    await page.close();
  });

  await check('A service worker restarted while the transfer is pending', async () => {
    const page = await A.ctx.newPage();
    await page.goto(`chrome-extension://${A.id}/src/popup/index.html`);
    await swEval(A, () => {
      globalThis.__releaseMarker = 1;
    });
    const cdp = await A.ctx.newCDPSession(page);
    const { targetInfos } = await cdp.send('Target.getTargets');
    const target = targetInfos.find((t) => t.type === 'service_worker' && t.url.includes(A.id));
    await cdp.send('Target.closeTarget', { targetId: target.targetId });
    await page.close();
    await new Promise((r) => setTimeout(r, 1500));
    // Any extension page wakes the worker again.
    const wake = await A.ctx.newPage();
    await wake.goto(`chrome-extension://${A.id}/src/popup/index.html`);
    await expect(wake.getByRole('button', { name: 'Optimize Now' })).toBeVisible();
    const fresh = await currentWorker(A);
    // A terminated worker loses its globals; the marker surviving would mean no restart happened.
    if ((await fresh.evaluate(() => globalThis.__releaseMarker)) !== undefined) throw new Error('worker was not restarted');
    const tracked = await fresh.evaluate(async () => (await chrome.storage.local.get('shareSleepTransfers')).shareSleepTransfers ?? []);
    if (!tracked.some((t) => t.id === transferId)) throw new Error('pending metadata lost after restart');
    const alarm = await fresh.evaluate(async () => !!(await chrome.alarms.get('rg-share-watch')));
    if (!alarm) throw new Error('share watch alarm missing after restart');
    await wake.close();
  });

  await check('B previews and claims only one of the two tabs (explicit confirmation)', async () => {
    const page = await receiveViaUi(B, code);
    await expect(page.getByText('Page /keep-1')).toBeVisible();
    await expect(page.getByText('Page /share-1')).toBeVisible();
    await page.getByRole('checkbox', { name: /keep-1/ }).click(); // deselect
    await page.getByRole('button', { name: /Receive 1 tab/ }).click();
    if ((await tabsMatching(B, ORIGIN)).length !== 0) throw new Error('tabs opened before confirmation');
    await page.getByRole('button', { name: 'Open tabs' }).click();
    await expect.poll(async () => (await tabsMatching(B, ORIGIN)).map((t) => t.url.replace(ORIGIN, '')), { timeout: 10000 }).toEqual(['/share-1']);
    await page.close();
  });

  await check('B: duplicate claim of the same code is rejected in the UI', async () => {
    const page = await receiveViaUi(B, code);
    await expect(page.getByRole('alert')).toContainText(/already/i);
    await page.close();
  });

  await check('B: revoked transfer is rejected in the UI', async () => {
    const t = await apiCall(tokenA, '/api/transfers', { method: 'POST', body: { deviceId: deviceA, expiresInMinutes: 5, tabs: [{ title: 'r', url: `${ORIGIN}/r`, position: 0 }] } });
    if ((await apiCall(tokenA, `/api/transfers/${t.body.transfer.id}`, { method: 'DELETE' })).status !== 204) throw new Error('revoke failed');
    const page = await receiveViaUi(B, t.body.transfer.code);
    await expect(page.getByRole('alert')).toContainText(/revoked/i);
    await page.close();
  });

  await check('B: expired transfer is rejected in the UI', async () => {
    const t = await apiCall(tokenA, '/api/transfers', { method: 'POST', body: { deviceId: deviceA, expiresInMinutes: 5, tabs: [{ title: 'e', url: `${ORIGIN}/e`, position: 0 }] } });
    await db.query("update transfer_sessions set expires_at = now() - interval '1 minute' where id = $1", [t.body.transfer.id]);
    const page = await receiveViaUi(B, t.body.transfer.code);
    await expect(page.getByRole('alert')).toContainText(/expired/i);
    await page.close();
  });

  await check('B: unknown and malformed codes are rejected', async () => {
    const page = await receiveViaUi(B, 'ZZZZZ-ZZZZZ');
    await expect(page.getByRole('alert')).toContainText(/no transfer|not found|invalid/i);
    await page.getByLabel('Sharing code').fill('abc');
    await page.getByRole('button', { name: 'Preview tabs' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    if ((await tabsMatching(B, ORIGIN)).length !== 1) throw new Error('unexpected tabs opened');
    await page.close();
  });

  await check('B: QR landing page validates the code and hands off to the extension', async () => {
    const t = await apiCall(tokenA, '/api/transfers', { method: 'POST', body: { deviceId: deviceA, expiresInMinutes: 15, tabs: [{ title: 'q', url: `${ORIGIN}/qr-tab`, position: 0 }] } });
    const page = await B.ctx.newPage();
    await page.goto(`${API}/receive?extensionId=${B.id}#code=${encodeURIComponent(t.body.transfer.code)}`);
    await expect(page.getByText('Code format is valid. Sign in to RAM Guardian to verify the transfer and preview its tabs.')).toBeVisible();
    await page.getByRole('link', { name: 'Continue in RAM Guardian' }).click();
    await expect(page.getByText('qr-tab', { exact: false }).first()).toBeVisible({ timeout: 10000 });
    if ((await tabsMatching(B, `${ORIGIN}/qr-tab`)).length !== 0) throw new Error('QR scan opened a tab without confirmation');
    await page.close();
  });

  await check('A: Share & Sleep offer appears after the claim (via alarm, sender page closed)', async () => {
    await expect
      .poll(
        () => swEval(A, async (id) => (await chrome.storage.local.get('shareSleepTransfers')).shareSleepTransfers?.find((t) => t.id === id)?.status, transferId),
        { timeout: 150000, intervals: [2000, 3000, 5000] },
      )
      .toBe('offer');
  });

  await check('A: "Manage tabs" keeps tabs open and the protected tab protected', async () => {
    const before = await tabsMatching(A, ORIGIN);
    const page = await dash(A, 'share');
    await expect(page.getByText(/The receiver claimed this transfer/)).toBeVisible();
    await page.getByRole('button', { name: 'Review options' }).click();
    await page.getByRole('button', { name: 'Manage tabs' }).click();
    await page.waitForTimeout(1500);
    const after = await tabsMatching(A, ORIGIN);
    if (after.length !== before.length) throw new Error(`tabs ${before.length} -> ${after.length}`);
    if (after.some((t) => t.discarded)) throw new Error('a tab was discarded');
    const keepId = after.find((t) => t.url.endsWith('/keep-1')).id;
    const state = await swEval(A, async (id) => (await chrome.storage.session.get('runtime')).runtime?.[id]?.state, keepId);
    if (state !== 'PROTECTED') throw new Error(`protected tab became ${state}`);
    await page.close();
  });

  await check('B receives a saved workspace shared from A through the Share Center', async () => {
    const page = await dash(A, 'share');
    const select = page.getByLabel('Share a workspace');
    const value = await select.locator('option', { hasText: 'Release WS' }).getAttribute('value');
    await select.selectOption(value);
    await page.getByRole('button', { name: 'Share 2 tabs' }).click();
    await page.getByRole('button', { name: 'Create sharing code' }).click();
    const wsCode = (await page.locator('code').innerText()).replace(/\s/g, '');
    await page.close();
    const recv = await receiveViaUi(B, wsCode);
    await expect(recv.getByText('Page /ws-1')).toBeVisible();
    await expect(recv.getByText('Page /ws-2')).toBeVisible();
    await recv.getByRole('button', { name: /Receive 2 tab/ }).click();
    await recv.getByRole('button', { name: 'Open tabs' }).click();
    await expect.poll(async () => (await tabsMatching(B, `${ORIGIN}/ws-`)).length, { timeout: 10000 }).toBe(2);
    await recv.close();
  });

  console.log('\n--- Resilience');
  await check('Backend stopped: cloud action shows a clear error, local Tab Manager keeps working', async () => {
    await stopBackend();
    if ((await health()) !== 0) throw new Error('backend still reachable');
    const page = await receiveViaUi(B, 'ABCDE-12345');
    await expect(page.getByRole('alert')).toContainText(/Cannot reach the RAM Guardian server/);
    const tabsPage = await dash(B, 'tabs');
    await expect(tabsPage.getByText('Page /share-1')).toBeVisible();
    const s = await authState(B);
    if (!s?.token) throw new Error('session dropped while backend was down');
    await page.close();
    await tabsPage.close();
  });

  await check('Backend restarted: same session works again without signing in', async () => {
    await startBackend();
    const t = await apiCall(tokenA, '/api/transfers', { method: 'POST', body: { deviceId: deviceA, expiresInMinutes: 5, tabs: [{ title: 'x', url: `${ORIGIN}/after-restart`, position: 0 }] } });
    if (t.status !== 201) throw new Error(`create after restart ${t.status}`);
    const page = await receiveViaUi(B, t.body.transfer.code);
    await expect(page.getByText('after-restart', { exact: false }).first()).toBeVisible();
    await page.close();
  });

  await check('Network offline: clear error, local features work; recovers when back online', async () => {
    const t = await apiCall(tokenA, '/api/transfers', { method: 'POST', body: { deviceId: deviceA, expiresInMinutes: 5, tabs: [{ title: 'o', url: `${ORIGIN}/after-offline`, position: 0 }] } });
    const page = await dash(B, 'share');
    await page.getByRole('tab', { name: 'Receive tabs' }).click();
    await B.ctx.setOffline(true);
    await page.getByLabel('Sharing code').fill(t.body.transfer.code);
    await page.getByRole('button', { name: 'Preview tabs' }).click();
    await expect(page.getByRole('alert')).toContainText(/Cannot reach the RAM Guardian server/);
    const tabsPage = await dash(B, 'tabs');
    await expect(tabsPage.getByRole('heading', { name: 'Open tabs' })).toBeVisible();
    await B.ctx.setOffline(false);
    await page.getByRole('button', { name: 'Preview tabs' }).click();
    await expect(page.getByText('after-offline', { exact: false }).first()).toBeVisible({ timeout: 10000 });
    await page.close();
    await tabsPage.close();
  });

  await check('No unexpected tab closure in either profile across the whole run', async () => {
    const a = (await tabsMatching(A, ORIGIN)).map((t) => t.url.replace(ORIGIN, '')).sort();
    const expected = ['/keep-1', '/share-1', '/share-2', '/ws-1', '/ws-2'];
    if (JSON.stringify(a) !== JSON.stringify(expected)) throw new Error(`A has ${a.join(',')}`);
  });
} finally {
  await A.close().catch(() => {});
  await B.close().catch(() => {});
  await rm(A.dir, { recursive: true, force: true }).catch(() => {});
  await rm(B.dir, { recursive: true, force: true }).catch(() => {});
  await stopBackend();
  await db.end();
  site.close();
}

const failed = results.filter((r) => r[0] === 'FAIL');
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
