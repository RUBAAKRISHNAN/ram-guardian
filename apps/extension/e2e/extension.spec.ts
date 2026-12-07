import { chromium, expect, test, type BrowserContext, type Worker } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Loads the built extension (apps/extension/dist) into Chromium and exercises the real
 * service worker, chrome.* APIs and UI. Run `npm run build` first (test:e2e does this).
 */
const EXTENSION_PATH = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');

let context: BrowserContext;
let worker: Worker;
let extensionId: string;
let site: Server;
let origin: string;

test.beforeAll(async () => {
  // Local pages so the test does not depend on the network.
  site = createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(`<!doctype html><title>Page ${req.url}</title><h1>${req.url}</h1>`);
  });
  await new Promise<void>((r) => site.listen(0, '127.0.0.1', r));
  origin = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;

  context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
  });
  worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  extensionId = new URL(worker.url()).host;
  // The first-run welcome screen has its own test below; every other test starts past it.
  await worker.evaluate(() => chrome.storage.local.set({ welcomeDone: true }));
});

test.afterAll(async () => {
  await context?.close();
  site?.close();
});

test('service worker starts and schedules its alarm', async () => {
  // Messages sent from the worker to itself are not delivered, so read state directly.
  const alarms = await worker.evaluate(async () => (await chrome.alarms.getAll()).map((a) => a.name));
  expect(alarms).toContain('rg-tick');
});

test('dashboard lists real tabs with states', async () => {
  const a = await context.newPage();
  await a.goto(`${origin}/alpha`);
  const b = await context.newPage();
  await b.goto(`${origin}/beta`);

  const dash = await context.newPage();
  await dash.goto(`chrome-extension://${extensionId}/src/dashboard/index.html#/tabs`);
  await expect(dash.getByRole('heading', { name: 'Tab Manager', level: 1 })).toBeVisible();
  await expect(dash.getByRole('heading', { name: 'Open tabs' })).toBeVisible();
  await expect(dash.getByText('Page /alpha')).toBeVisible();
  await expect(dash.getByText('Page /beta')).toBeVisible();
  await expect(dash.getByText(/tabs ·/).first()).toBeVisible();
});

test('Never Pause This Tab persists a protection rule', async () => {
  const page = await context.newPage();
  await page.goto(`${origin}/protect-me`);
  const dash = await context.newPage();
  await dash.goto(`chrome-extension://${extensionId}/src/dashboard/index.html#/tabs`);
  const row = dash.locator('li', { hasText: 'Page /protect-me' });
  await row.getByRole('button', { name: 'Tab actions' }).click();
  await dash.getByRole('menuitem', { name: 'Never pause this tab' }).click();
  await expect(row.getByText('Protected')).toBeVisible();

  const rules = await dash.evaluate(async () => (await chrome.storage.local.get('tabRules')).tabRules as Record<string, { rule: string }>);
  expect(Object.values(rules).some((r) => r.rule === 'protected')).toBe(true);
});

test('popup shows counts and memory measured by chrome.system.memory', async () => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
  await expect(popup.getByText('RAM Guardian')).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Optimize Now' })).toBeVisible();
  await popup.getByRole('button', { name: 'Optimize Now' }).click();
  await expect(popup.getByText(/eligible inactive tabs|Paused activity/)).toBeVisible();
  const memory = await popup.evaluate(async () => (await chrome.storage.local.get('memory')).memory as Array<{ capacity: number }>);
  expect(memory.length).toBeGreaterThan(0);
  expect(memory[0]!.capacity).toBeGreaterThan(0);
});

test('protected websites can be added in settings', async () => {
  const dash = await context.newPage();
  await dash.goto(`chrome-extension://${extensionId}/src/dashboard/index.html#/settings`);
  await dash.getByLabel('Website to protect').fill('https://www.Example.com/path');
  await dash.getByRole('button', { name: 'Add' }).click();
  await expect(dash.getByText('example.com', { exact: true })).toBeVisible();
  const rules = await dash.evaluate(async () => (await chrome.storage.local.get('domainRules')).domainRules as Record<string, unknown>);
  expect(Object.keys(rules)).toContain('example.com');
});

test('workspace can be saved from the tab manager and restored', async () => {
  const page = await context.newPage();
  await page.goto(`${origin}/workspace-tab`);
  const dash = await context.newPage();
  await dash.goto(`chrome-extension://${extensionId}/src/dashboard/index.html#/tabs`);
  await dash.getByRole('checkbox', { name: 'Select Page /workspace-tab' }).click();
  await dash.getByRole('button', { name: 'Save workspace' }).click();
  await dash.getByLabel('Workspace name').fill('E2E');
  await dash.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dash.getByText(/Saved 1 tab/)).toBeVisible();

  await dash.goto(`chrome-extension://${extensionId}/src/dashboard/index.html#/workspaces`);
  await expect(dash.getByText('E2E', { exact: true })).toBeVisible();
  const before = context.pages().length;
  await dash.getByRole('button', { name: 'Restore' }).first().click();
  await dash.getByRole('button', { name: 'Open here' }).click();
  await expect.poll(() => context.pages().length).toBeGreaterThan(before);
});

test('first run shows the welcome screen once, then the dashboard', async () => {
  await worker.evaluate(() => chrome.storage.local.remove('welcomeDone'));
  const dash = await context.newPage();
  await dash.goto(`chrome-extension://${extensionId}/src/dashboard/index.html#/`);
  await expect(dash.getByRole('heading', { name: 'Welcome to RAM Guardian' })).toBeVisible();
  await dash.getByRole('button', { name: 'Continue' }).click();
  await expect(dash.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
  await dash.reload();
  await expect(dash.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
  expect(await worker.evaluate(async () => (await chrome.storage.local.get('settings')).settings?.autoUnload ?? false)).toBe(false);
  await dash.close();
});

// Runs last: it unloads idle tabs in the shared context.
test('Keep awake protects a tab from unloading; dashboard tiles open the matching tabs', async () => {
  const kept = await context.newPage();
  await kept.goto(`${origin}/kept-awake`);
  const idle = await context.newPage();
  await idle.goto(`${origin}/goes-idle`);

  const dash = await context.newPage();
  await dash.goto(`chrome-extension://${extensionId}/src/dashboard/index.html#/tabs`);
  const keep = dash.getByRole('button', { name: 'Keep Page /kept-awake awake' });
  await keep.click();
  await expect(keep).toHaveAttribute('aria-pressed', 'true');

  await dash.goto(`chrome-extension://${extensionId}/src/dashboard/index.html#/`);
  await dash.getByRole('switch', { name: 'Unload idle tabs' }).click();
  await expect(dash.getByRole('switch', { name: 'Unload idle tabs' })).toHaveAttribute('aria-checked', 'true');
  await dash.getByRole('button', { name: 'Optimize Now' }).click();
  await expect(dash.getByText(/Unloaded \d+ idle tab/).first()).toBeVisible();

  const discarded = async (path: string) =>
    worker.evaluate(async (url) => (await chrome.tabs.query({})).find((t) => t.url === url)?.discarded, `${origin}${path}`);
  expect(await discarded('/kept-awake')).toBe(false);
  expect(await discarded('/goes-idle')).toBe(true);

  await dash.getByRole('button', { name: /^Unloaded: \d+\. Show these tabs/ }).click();
  await expect(dash).toHaveURL(/#\/tabs\?state=UNLOADED/);
  await expect(dash.getByLabel('Filter by state')).toHaveValue('UNLOADED');
  await expect(dash.getByText('Page /goes-idle')).toBeVisible();
  await expect(dash.getByText('Page /kept-awake')).toHaveCount(0);

  // Releasing the tab makes it eligible again.
  await dash.getByLabel('Filter by state').selectOption('ALL');
  await dash.getByRole('button', { name: 'Keep Page /kept-awake awake' }).click();
  await expect(dash.getByRole('button', { name: 'Keep Page /kept-awake awake' })).toHaveAttribute('aria-pressed', 'false');
});
