import { chromium, expect, test, type BrowserContext, type Worker } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { createApp, type AppOptions } from '../../server/src/app.js';
import type { Database } from '../../server/src/database/client.js';
import * as schema from '../../server/src/database/schema.js';
import { transferSessions } from '../../server/src/database/schema.js';

const EXTENSION_PATH = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');
const SERVER_MIGRATIONS = resolve(dirname(fileURLToPath(import.meta.url)), '../../server/drizzle');
const TEST_CONFIG: AppOptions = {
  NODE_ENV: 'test',
  BCRYPT_ROUNDS: 4,
  SESSION_TTL_DAYS: 7,
  SHARE_CODE_PEPPER: 'cross-profile-test-pepper-0123456789-abcdefgh',
  CORS_ORIGINS: '',
  ALLOW_ANY_EXTENSION_ORIGIN: true,
  TRUST_PROXY: false,
  RATE_LIMIT_ENABLED: false,
};

async function workerFor(context: BrowserContext): Promise<Worker> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await worker.evaluate(() => chrome.storage.local.set({ welcomeDone: true }));
  return worker;
}

async function setBackendUrl(worker: Worker, url: string): Promise<void> {
  await worker.evaluate(async (serverUrl) => {
    const stored = await chrome.storage.local.get('settings');
    const settings = (stored.settings as Record<string, unknown> | undefined) ?? {};
    await chrome.storage.local.set({ settings: { ...settings, serverUrl } });
  }, url);
}

async function registerProfile(context: BrowserContext, extensionId: string, name: string, email: string): Promise<void> {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/src/dashboard/index.html#/settings`);
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('cross-profile-test-42');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText(email)).toBeVisible({ timeout: 15_000 });
  await page.close();
}

async function extensionState(worker: Worker): Promise<{ token: string; deviceId: string | null }> {
  return worker.evaluate(async () => {
    const { auth } = (await chrome.storage.local.get('auth')) as {
      auth?: { token: string; deviceId: string | null };
    };
    if (!auth?.token) throw new Error('Extension profile is not authenticated');
    return { token: auth.token, deviceId: auth.deviceId };
  });
}

async function apiRequest<T>(
  baseUrl: string,
  token: string,
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<{ status: number; body: T }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  return { status: response.status, body: (await response.json().catch(() => null)) as T };
}

async function deviceIdForProfile(baseUrl: string, state: { token: string; deviceId: string | null }): Promise<string> {
  if (state.deviceId) return state.deviceId;
  const result = await apiRequest<{ items: Array<{ id: string }> }>(baseUrl, state.token, '/api/devices');
  if (result.status !== 200 || !result.body.items[0]) throw new Error('Authenticated profile has no registered device');
  return result.body.items[0].id;
}

test('two isolated Chromium profiles share real tabs through the backend', async () => {
  test.setTimeout(180_000);
  const client = new PGlite();
  const testDb = drizzle(client, { schema });
  await migrate(testDb, { migrationsFolder: SERVER_MIGRATIONS });
  const backendDb = testDb as unknown as Database;
  const { app } = createApp(backendDb, TEST_CONFIG);
  const backendServer = app.listen(0);
  const site: Server = createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(`<!doctype html><title>Page ${req.url}</title><h1>Page ${req.url}</h1>`);
  });
  let senderContext: BrowserContext | undefined;
  let receiverContext: BrowserContext | undefined;
  const profiles: string[] = [];

  try {
    await Promise.all([
      new Promise<void>((resolveListen, reject) => {
        backendServer.once('error', reject);
        backendServer.once('listening', () => resolveListen());
      }),
      new Promise<void>((resolveListen, reject) => {
        site.once('error', reject);
        site.listen(0, '127.0.0.1', () => resolveListen());
      }),
    ]);

    const backendPort = (backendServer.address() as { port: number }).port;
    const sitePort = (site.address() as { port: number }).port;
    const backendUrl = `http://localhost:${backendPort}`;
    const siteOrigin = `http://127.0.0.1:${sitePort}`;
    const senderProfile = await mkdtemp(join(tmpdir(), 'ram-guardian-sender-'));
    const receiverProfile = await mkdtemp(join(tmpdir(), 'ram-guardian-receiver-'));
    profiles.push(senderProfile, receiverProfile);

    const args = [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`];
    senderContext = await chromium.launchPersistentContext(senderProfile, { channel: 'chromium', headless: true, args });
    receiverContext = await chromium.launchPersistentContext(receiverProfile, { channel: 'chromium', headless: true, args });
    const senderWorker = await workerFor(senderContext);
    const receiverWorker = await workerFor(receiverContext);
    const senderExtensionId = new URL(senderWorker.url()).host;
    const receiverExtensionId = new URL(receiverWorker.url()).host;
    expect(receiverExtensionId).toBe(senderExtensionId);
    await setBackendUrl(senderWorker, backendUrl);
    await setBackendUrl(receiverWorker, backendUrl);

    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const senderEmail = `sender-${suffix}@example.test`;
    const receiverEmail = `receiver-${suffix}@example.test`;
    await registerProfile(senderContext, senderExtensionId, 'Sender', senderEmail);
    await registerProfile(receiverContext, receiverExtensionId, 'Receiver', receiverEmail);

    const senderOne = await senderContext.newPage();
    await senderOne.goto(`${siteOrigin}/sender-one`);
    const senderTwo = await senderContext.newPage();
    await senderTwo.goto(`${siteOrigin}/sender-two`);
    const sourceTabs = await senderWorker.evaluate(async (origin) =>
      (await chrome.tabs.query({})).filter((tab) => tab.url?.startsWith(origin)).map((tab) => tab.id),
    siteOrigin);
    expect(sourceTabs).toHaveLength(2);
    const senderPage = await senderContext.newPage();
    await senderPage.goto(`chrome-extension://${senderExtensionId}/src/dashboard/index.html#/tabs`);
    await senderPage.getByRole('checkbox', { name: 'Select Page /sender-one' }).click();
    await senderPage.getByRole('checkbox', { name: 'Select Page /sender-two' }).click();
    await senderPage.getByRole('button', { name: 'Share', exact: true }).click();
    await expect(senderPage.getByRole('button', { name: 'Share 2 tabs' })).toBeVisible();
    await senderPage.getByRole('button', { name: 'Share 2 tabs' }).click();
    await senderPage.getByRole('button', { name: 'Create sharing code' }).click();
    const code = (await senderPage.locator('code').innerText()).replace(/\s/g, '');
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/);
    await expect(senderPage.getByAltText('QR code containing the sharing code')).toHaveAttribute('src', /^data:image\/png;base64,/);

    const senderState = await extensionState(senderWorker);
    const senderDeviceId = await deviceIdForProfile(backendUrl, senderState);
    const tracked = await senderWorker.evaluate(async () => {
      const { shareSleepTransfers } = await chrome.storage.local.get('shareSleepTransfers');
      return shareSleepTransfers as Array<{ id: string; sourceTabIds: number[]; offerSleep: boolean }>;
    });
    const transfer = tracked[tracked.length - 1]!;
    expect(transfer.sourceTabIds).toHaveLength(2);
    expect(transfer.offerSleep).toBe(true);
    const receiverState = await extensionState(receiverWorker);
    const receiverDeviceId = await deviceIdForProfile(backendUrl, receiverState);
    const unauthorized = await apiRequest<{ error: { code: string } }>(backendUrl, receiverState.token, `/api/transfers/${transfer.id}`);
    expect(unauthorized.status).toBe(404);

    const invalidLanding = await receiverContext.newPage();
    await invalidLanding.goto(`${backendUrl}/receive?extensionId=${receiverExtensionId}#code=not-a-code`);
    await expect(invalidLanding.getByText(/sharing code is malformed/i)).toBeVisible();
    await expect(invalidLanding.getByRole('link', { name: 'Continue in RAM Guardian' })).toBeHidden();
    await expect(invalidLanding.getByText(/enter this code manually/i)).toBeVisible();
    await invalidLanding.close();

    const qrLanding = await receiverContext.newPage();
    await qrLanding.goto(`${backendUrl}/receive?extensionId=${receiverExtensionId}#code=${encodeURIComponent(code)}`);
    await expect(qrLanding.getByText('Code format is valid. Sign in to RAM Guardian to verify the transfer and preview its tabs.')).toBeVisible();
    const continueLink = qrLanding.getByRole('link', { name: 'Continue in RAM Guardian' });
    await expect(continueLink).toHaveAttribute(
      'href',
      `chrome-extension://${receiverExtensionId}/src/dashboard/index.html#/share?code=${encodeURIComponent(code)}`,
    );
    await continueLink.click();
    await expect(qrLanding).toHaveURL(new RegExp(`/src/dashboard/index\\.html#/share\\?code=`));
    await expect(qrLanding.getByText('Page /sender-one')).toBeVisible();
    await expect(qrLanding.getByText('Page /sender-two')).toBeVisible();

    await senderPage.close();
    await qrLanding.getByRole('button', { name: /Receive 2 tab/ }).click();
    await qrLanding.getByRole('button', { name: 'Open tabs' }).click();
    await expect
      .poll(
        () =>
          receiverWorker.evaluate(async (origin) =>
            (await chrome.tabs.query({})).filter((tab) => tab.url?.startsWith(origin)).length,
          siteOrigin),
        { timeout: 15_000 },
      )
      .toBeGreaterThanOrEqual(2);

    const duplicateClaim = await apiRequest<{ error: { code: string } }>(
      backendUrl,
      receiverState.token,
      `/api/transfers/${transfer.id}/claim`,
      {
        method: 'POST',
        body: { code, deviceId: receiverDeviceId, tabIds: ['00000000-0000-4000-8000-000000000000'] },
      },
    );
    expect(duplicateClaim.status).toBe(409);

    const transferRequest = (deviceId: string) => ({
      deviceId,
      expiresInMinutes: 5,
      tabs: [{ title: 'Integration tab', url: `${siteOrigin}/api-case`, position: 0 }],
    });
    const revoked = await apiRequest<{ transfer: { id: string; code: string } }>(backendUrl, senderState.token, '/api/transfers', {
      method: 'POST',
      body: transferRequest(senderDeviceId),
    });
    expect(revoked.status).toBe(201);
    expect((await apiRequest(backendUrl, senderState.token, `/api/transfers/${revoked.body.transfer.id}`, { method: 'DELETE' })).status).toBe(204);
    expect(
      (await apiRequest(backendUrl, receiverState.token, '/api/transfers/lookup', {
        method: 'POST',
        body: { code: revoked.body.transfer.code },
      })).status,
    ).toBe(410);

    const expired = await apiRequest<{ transfer: { id: string; code: string } }>(backendUrl, senderState.token, '/api/transfers', {
      method: 'POST',
      body: transferRequest(senderDeviceId),
    });
    expect(expired.status).toBe(201);
    await backendDb
      .update(transferSessions)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(transferSessions.id, expired.body.transfer.id));
    expect(
      (
        await apiRequest(backendUrl, receiverState.token, '/api/transfers/lookup', {
          method: 'POST',
          body: { code: expired.body.transfer.code },
        })
      ).status,
    ).toBe(410);

    await senderWorker.evaluate(async () => {
      await chrome.storage.local.set({
        domainRules: { '127.0.0.1': { pattern: '127.0.0.1', createdAt: Date.now() } },
      });
    });
    await expect
      .poll(
        () =>
          senderWorker.evaluate((transferId) =>
            chrome.storage.local.get('shareSleepTransfers').then(({ shareSleepTransfers }) =>
              (shareSleepTransfers as Array<{ id: string; status: string }>).find((item) => item.id === transferId)?.status,
            ),
          transfer.id),
        { timeout: 80_000, intervals: [1000, 2000, 3000] },
      )
      .toBe('offer');

    const reopenedSenderPage = await senderContext.newPage();
    await reopenedSenderPage.goto(`chrome-extension://${senderExtensionId}/src/dashboard/index.html#/share`);
    await expect(reopenedSenderPage.getByText(/The receiver claimed this transfer/)).toBeVisible();
    await reopenedSenderPage.getByRole('button', { name: 'Review options' }).click();
    await reopenedSenderPage.getByRole('button', { name: 'Manage tabs' }).click();
    await expect
      .poll(
        () =>
          senderWorker.evaluate(async (sourceId) => {
            const { runtime } = await chrome.storage.session.get('runtime');
            return (runtime as Record<string, { state: string }>)[sourceId]?.state;
          }, sourceTabs[0]!),
        { timeout: 10_000 },
      )
      .toBe('PROTECTED');

    await expect(reopenedSenderPage.getByText(/processed|protected|paused|managed/i).first()).toBeVisible();
  } finally {
    await senderContext?.close();
    await receiverContext?.close();
    await new Promise<void>((resolveClose) => backendServer.close(() => resolveClose()));
    await new Promise<void>((resolveClose) => site.close(() => resolveClose()));
    await client.close();
    await Promise.all(profiles.map((profile) => rm(profile, { recursive: true, force: true })));
  }
});
