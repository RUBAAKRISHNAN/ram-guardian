import { beforeEach, describe, expect, it } from 'vitest';
import { Engine } from './engine';
import { Store } from './storage';
import { FakeBrowser, MemoryArea } from './testUtils';

const MIN = 60_000;

let local: MemoryArea;
let session: MemoryArea;
let browser: FakeBrowser;
let engine: Engine;

function stateOf(snapshot: Awaited<ReturnType<Engine['snapshot']>>, id: number) {
  return snapshot.tabs.find((t) => t.id === id)!;
}

beforeEach(async () => {
  local = new MemoryArea();
  session = new MemoryArea();
  browser = new FakeBrowser();
  engine = new Engine(new Store(local, session), browser);
  await engine.updateSettings({ inactivityMinutes: 5, mode: 'BALANCED', autoEscalate: false });
});

describe('activity tracking', () => {
  it('starts the idle clock of the previously active tab on activation', async () => {
    browser.addTab({ id: 1, url: 'https://a.com', active: true });
    browser.addTab({ id: 2, url: 'https://b.com' });
    await engine.reconcileOnStartup(false);
    browser.advance(3 * MIN);
    browser.activate(2);
    await engine.onActivated(2, 1);
    browser.advance(2 * MIN);
    const snap = await engine.snapshot();
    expect(stateOf(snap, 1).idleMs).toBe(2 * MIN);
    expect(stateOf(snap, 2).state).toBe('ACTIVE');
    expect(stateOf(snap, 2).idleMs).toBe(0);
  });

  it('falls back to tab.lastAccessed when no runtime exists', async () => {
    browser.addTab({ id: 1, url: 'https://a.com', lastAccessed: browser.clock - 7 * MIN });
    const snap = await engine.snapshot();
    expect(stateOf(snap, 1).idleMs).toBe(7 * MIN);
  });
});

describe('automatic management', () => {
  it('pauses media only after the inactivity threshold', async () => {
    browser.addTab({ id: 1, url: 'https://news.com', active: true });
    browser.addTab({ id: 2, url: 'https://video.com', lastAccessed: browser.clock }, { playingMedia: 2 });
    await engine.reconcileOnStartup(false);

    browser.advance(4 * MIN);
    await engine.tick();
    expect(stateOf(await engine.snapshot(), 2).state).toBe('AUTO_MANAGED');
    expect(browser.injections).toBe(0);

    browser.advance(2 * MIN);
    const { managed } = await engine.tick();
    expect(managed).toEqual([expect.objectContaining({ tabId: 2, state: 'PAUSED' })]);
    const tab = stateOf(await engine.snapshot(), 2);
    expect(tab.state).toBe('PAUSED');
    expect(tab.actions).toEqual(['media:2']);
    expect(browser.pages.get(2)!.playingMedia).toBe(0);
  });

  it('never pauses the active tab', async () => {
    browser.addTab({ id: 1, url: 'https://a.com', active: true, lastAccessed: 0 }, { playingMedia: 1 });
    browser.advance(60 * MIN);
    await engine.tick();
    await engine.optimizeNow();
    expect(stateOf(await engine.snapshot(), 1).state).toBe('ACTIVE');
    expect(browser.injections).toBe(0);
  });

  it('reports AUTO_MANAGED honestly when there is nothing to pause', async () => {
    browser.addTab({ id: 1, url: 'https://static.com', lastAccessed: 0 });
    await engine.tick();
    const tab = stateOf(await engine.snapshot(), 1);
    expect(tab.state).toBe('AUTO_MANAGED');
    expect(tab.reason).toMatch(/native background throttling/);
  });

  it('does not inject without website access', async () => {
    browser.hostAccess = false;
    browser.addTab({ id: 1, url: 'https://video.com', lastAccessed: 0 }, { playingMedia: 1 });
    await engine.tick();
    expect(browser.injections).toBe(0);
    expect(stateOf(await engine.snapshot(), 1).reason).toMatch(/grant website access/);
  });

  it('respects the autoManage switch', async () => {
    await engine.updateSettings({ autoManage: false });
    browser.addTab({ id: 1, url: 'https://video.com', lastAccessed: 0 }, { playingMedia: 1 });
    await engine.tick();
    expect(browser.injections).toBe(0);
  });

  it('NORMAL mode waits twice as long as BALANCED', async () => {
    await engine.updateSettings({ mode: 'NORMAL' });
    browser.addTab({ id: 1, url: 'https://v.com', lastAccessed: browser.clock - 6 * MIN }, { playingMedia: 1 });
    await engine.tick();
    expect(stateOf(await engine.snapshot(), 1).state).toBe('AUTO_MANAGED');
    browser.advance(5 * MIN);
    await engine.tick();
    expect(stateOf(await engine.snapshot(), 1).state).toBe('PAUSED');
  });
});

describe('protection', () => {
  it('protects pinned and audible tabs by default', async () => {
    browser.addTab({ id: 1, url: 'https://pinned.com', pinned: true, lastAccessed: 0 }, { playingMedia: 1 });
    browser.addTab({ id: 2, url: 'https://music.com', audible: true, lastAccessed: 0 }, { playingMedia: 1 });
    await engine.tick();
    const snap = await engine.snapshot();
    expect(stateOf(snap, 1).state).toBe('PROTECTED');
    expect(stateOf(snap, 2).state).toBe('PROTECTED');
    expect(browser.injections).toBe(0);
  });

  it('honours Never Pause This Tab and Never Pause This Website', async () => {
    browser.addTab({ id: 1, url: 'https://a.com/x', lastAccessed: 0 }, { playingMedia: 1 });
    browser.addTab({ id: 2, url: 'https://mail.google.com/', lastAccessed: 0 }, { playingMedia: 1 });
    await engine.setTabRule([1], 'protected');
    await engine.setDomainRule('google.com', true);
    await engine.tick();
    await engine.optimizeNow();
    const snap = await engine.snapshot();
    expect(stateOf(snap, 1).state).toBe('PROTECTED');
    expect(stateOf(snap, 2).state).toBe('PROTECTED');
    expect(browser.injections).toBe(0);
  });

  it('manual pause of a protected tab requires explicit override', async () => {
    browser.addTab({ id: 1, url: 'https://a.com', lastAccessed: 0 }, { playingMedia: 1 });
    await engine.setTabRule([1], 'protected');
    await expect(engine.pauseTabs([1])).rejects.toThrow(/Confirm to override/);
    const [r] = await engine.pauseTabs([1], true);
    expect(r!.state).toBe('PAUSED');
  });

  it('audible tabs cannot be overridden even manually', async () => {
    browser.addTab({ id: 1, url: 'https://a.com', audible: true, lastAccessed: 0 }, { playingMedia: 1 });
    await expect(engine.pauseTabs([1], true)).rejects.toThrow();
  });

  it('Allow Automatic Management opts a pinned tab in; Reset restores the default', async () => {
    browser.addTab({ id: 1, url: 'https://pinned.com', pinned: true, lastAccessed: 0 }, { playingMedia: 1 });
    await engine.setTabRule([1], 'allow');
    await engine.tick();
    expect(stateOf(await engine.snapshot(), 1).state).toBe('PAUSED');
    await engine.setTabRule([1], null);
    expect(stateOf(await engine.snapshot(), 1).rule).toBeNull();
  });

  it('rechecks protection immediately before applying management', async () => {
    browser.addTab({ id: 1, url: 'https://a.com', lastAccessed: 0 }, { playingMedia: 1 });
    // Tab starts playing audio between the query and the action.
    browser.tabs[0]!.audible = true;
    await engine.optimizeNow();
    expect(browser.injections).toBe(0);
  });

  it('protecting a paused tab resumes it', async () => {
    browser.addTab({ id: 1, url: 'https://a.com', lastAccessed: 0 }, { playingMedia: 1 });
    await engine.tick();
    await engine.setTabRule([1], 'protected');
    expect(browser.pages.get(1)!.playingMedia).toBe(1);
    expect(stateOf(await engine.snapshot(), 1).state).toBe('PROTECTED');
  });

  it('reconciles tab rules when tabs close', async () => {
    browser.addTab({ id: 1, url: 'https://a.com' });
    await engine.setTabRule([1], 'protected');
    await engine.onRemoved(1);
    expect(local.data.tabRules).toEqual({});
  });
});

describe('unsupported websites', () => {
  it('marks browser pages unsupported without injecting', async () => {
    browser.addTab({ id: 1, url: 'chrome://settings', lastAccessed: 0 });
    browser.addTab({ id: 2, url: 'https://chromewebstore.google.com/detail/x', lastAccessed: 0 });
    await engine.tick();
    const snap = await engine.snapshot();
    expect(stateOf(snap, 1).state).toBe('UNSUPPORTED');
    expect(stateOf(snap, 2).state).toBe('UNSUPPORTED');
    expect(browser.injections).toBe(0);
  });

  it('leaves pages that reject injection running and does not retry every tick', async () => {
    browser.addTab({ id: 1, url: 'https://blocked.com', lastAccessed: 0 }, { playingMedia: 1, blocksScripts: true });
    await engine.tick();
    await engine.tick();
    const tab = stateOf(await engine.snapshot(), 1);
    expect(tab.state).toBe('UNSUPPORTED');
    expect(tab.reason).toMatch(/left running/);
    expect(browser.injections).toBe(1);
  });
});

describe('resume behaviour', () => {
  it('resumes exactly the paused media when the user returns', async () => {
    browser.addTab({ id: 1, url: 'https://a.com', active: true });
    browser.addTab({ id: 2, url: 'https://video.com', lastAccessed: 0 }, { playingMedia: 3 });
    await engine.reconcileOnStartup(false);
    await engine.optimizeNow();
    expect(browser.pages.get(2)!.playingMedia).toBe(0);

    browser.activate(2);
    await engine.onActivated(2, 1);
    expect(browser.pages.get(2)!.playingMedia).toBe(3);
    expect(stateOf(await engine.snapshot(), 2).state).toBe('ACTIVE');
    const events = (local.data.events as Array<{ type: string }>).map((e) => e.type);
    expect(events).toContain('tab_resumed');
  });

  it('does not try to resume after the page navigated away', async () => {
    browser.addTab({ id: 1, url: 'https://video.com/a', lastAccessed: 0 }, { playingMedia: 1 });
    await engine.optimizeNow();
    browser.tabs[0]!.url = 'https://video.com/b';
    await engine.onUpdated(1, { url: 'https://video.com/b' });
    const before = browser.injections;
    browser.activate(1);
    await engine.onActivated(1, 1);
    expect(browser.injections).toBe(before);
  });
});

describe('service worker restart', () => {
  it('a new engine instance continues from persisted state', async () => {
    browser.addTab({ id: 1, url: 'https://a.com', active: true });
    browser.addTab({ id: 2, url: 'https://video.com' }, { playingMedia: 1 });
    await engine.reconcileOnStartup(false);
    await engine.setTabRule([1], 'protected');
    browser.activate(2);
    await engine.onActivated(2, 1);
    browser.activate(1);
    await engine.onActivated(1, 1);
    browser.advance(3 * MIN);

    // Worker is killed: in-memory state is gone, storage remains.
    const revived = new Engine(new Store(local, session), browser);
    browser.advance(3 * MIN);
    await revived.tick();
    const snap = await revived.snapshot();
    expect(stateOf(snap, 2).state).toBe('PAUSED');
    expect(stateOf(snap, 2).idleMs).toBe(6 * MIN);
    expect(stateOf(snap, 1).rule).toBe('protected');
  });

  it('re-attaches tab rules by URL after a browser restart', async () => {
    browser.addTab({ id: 1, url: 'https://keep.com' });
    await engine.setTabRule([1], 'protected');
    browser.tabs = [];
    session.data = {};
    browser.addTab({ id: 42, url: 'https://keep.com' });
    browser.addTab({ id: 43, url: 'https://other.com' });
    await engine.reconcileOnStartup(true);
    expect(Object.keys(local.data.tabRules as object)).toEqual(['42']);
  });
});

describe('memory and modes', () => {
  it('escalates the effective mode with memory pressure and notifies once', async () => {
    await engine.updateSettings({ autoEscalate: true, mode: 'NORMAL' });
    browser.memory = { capacity: 100, available: 5 };
    const r1 = await engine.tick();
    expect(r1.mode).toBe('EMERGENCY');
    await engine.tick();
    expect(browser.notifications).toEqual(['High memory pressure']);
  });

  it('records real memory utilization', async () => {
    browser.memory = { capacity: 200, available: 50 };
    const s = await engine.sampleMemory();
    expect(s!.utilization).toBe(75);
  });

  it('Gaming Mode manages all eligible inactive tabs now and keeps protection', async () => {
    browser.addTab({ id: 1, url: 'https://game.com', active: true });
    browser.addTab({ id: 2, url: 'https://video.com', lastAccessed: browser.clock }, { playingMedia: 1 });
    browser.addTab({ id: 3, url: 'https://music.com', audible: true }, { playingMedia: 1 });
    await engine.reconcileOnStartup(false);
    const results = await engine.setGamingMode(true);
    expect(results.find((r) => r.tabId === 2)!.state).toBe('PAUSED');
    expect(results.find((r) => r.tabId === 3)!.state).toBe('PROTECTED');
  });
});

describe('manual memory-saving actions', () => {
  it('unloading requires confirmation and skips protected tabs', async () => {
    browser.addTab({ id: 1, url: 'https://a.com' });
    browser.addTab({ id: 2, url: 'https://b.com', pinned: true });
    await expect(engine.unloadTabs([1, 2], false)).rejects.toThrow();
    expect(await engine.unloadTabs([1, 2], true)).toBe(1);
    expect(browser.discarded).toEqual([1]);
  });

  it('automatic unloading is off by default', async () => {
    browser.addTab({ id: 1, url: 'https://a.com', lastAccessed: 0 });
    browser.advance(600 * MIN);
    await engine.tick();
    await engine.optimizeNow();
    expect(browser.discarded).toEqual([]);
  });

  it('when enabled, unloads idle unprotected tabs after the unload delay and shows them as Unloaded', async () => {
    await engine.updateSettings({ autoUnload: true, unloadAfterMinutes: 30 });
    browser.addTab({ id: 1, url: 'https://work.com', active: true });
    browser.addTab({ id: 2, url: 'https://idle.com', lastAccessed: browser.clock });
    browser.addTab({ id: 3, url: 'https://pinned.com', pinned: true, lastAccessed: browser.clock });
    browser.addTab({ id: 4, url: 'https://music.com', audible: true, lastAccessed: browser.clock });
    browser.addTab({ id: 5, url: 'https://form.com', autoDiscardable: false, lastAccessed: browser.clock });
    browser.addTab({ id: 6, url: 'chrome://settings', lastAccessed: browser.clock });
    await engine.reconcileOnStartup(false);

    browser.advance(20 * MIN);
    await engine.tick();
    expect(browser.discarded).toEqual([]);

    browser.advance(11 * MIN);
    const { managed } = await engine.tick();
    expect(browser.discarded).toEqual([2]);
    expect(managed).toContainEqual(expect.objectContaining({ tabId: 2, state: 'UNLOADED' }));
    const snap = await engine.snapshot();
    expect(stateOf(snap, 2).state).toBe('UNLOADED');
    expect(snap.counts.unloaded).toBe(1);
    expect(browser.tabs.filter((t) => t.id === 2)).toHaveLength(1); // still in the tab strip, not closed
  });

  it('unloads sooner under memory pressure', async () => {
    await engine.updateSettings({ autoUnload: true, unloadAfterMinutes: 30, autoEscalate: true });
    browser.memory = { capacity: 100, available: 5 }; // 95% -> EMERGENCY, delay x 1/4
    browser.addTab({ id: 1, url: 'https://idle.com', lastAccessed: browser.clock });
    await engine.reconcileOnStartup(false);
    browser.advance(8 * MIN);
    await engine.tick();
    expect(browser.discarded).toEqual([1]);
  });

  it('with unloading enabled, Optimize Now unloads every idle unprotected tab immediately', async () => {
    await engine.updateSettings({ autoUnload: true });
    browser.addTab({ id: 1, url: 'https://work.com', active: true });
    browser.addTab({ id: 2, url: 'https://a.com', lastAccessed: browser.clock });
    browser.addTab({ id: 3, url: 'https://b.com', lastAccessed: browser.clock }, { playingMedia: 1 });
    browser.addTab({ id: 4, url: 'https://c.com', pinned: true, lastAccessed: browser.clock });
    await engine.reconcileOnStartup(false);
    const results = await engine.optimizeNow();
    expect(browser.discarded.sort()).toEqual([2, 3]);
    expect(results.filter((r) => r.state === 'UNLOADED').map((r) => r.tabId).sort()).toEqual([2, 3]);
    expect(results.find((r) => r.tabId === 4)!.state).toBe('PROTECTED');
  });
});
