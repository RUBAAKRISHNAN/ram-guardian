import type { BrowserApi, EngineTab } from './engine';
import type { PauseResult, ResumeResult } from './integrations';
import { pageSidePause } from './integrations';
import type { KeyValueArea } from './storage';

export class MemoryArea implements KeyValueArea {
  data: Record<string, unknown> = {};
  async get(keys: string | string[]) {
    const out: Record<string, unknown> = {};
    for (const k of Array.isArray(keys) ? keys : [keys]) {
      if (k in this.data) out[k] = structuredClone(this.data[k]);
    }
    return out;
  }
  async set(items: Record<string, unknown>) {
    for (const [k, v] of Object.entries(items)) this.data[k] = structuredClone(v);
  }
  async remove(keys: string | string[]) {
    for (const k of Array.isArray(keys) ? keys : [keys]) delete this.data[k];
  }
}

export interface FakePage {
  playingMedia: number;
  /** Simulate a page that blocks injection (e.g. an error page or policy-blocked site). */
  blocksScripts?: boolean;
  cooperative?: boolean;
}

/** Fake Chrome: tabs, per-page media state, permissions and memory, with a controllable clock. */
export class FakeBrowser implements BrowserApi {
  tabs: EngineTab[] = [];
  pages = new Map<number, FakePage & { pausedByUs: number }>();
  hostAccess = true;
  memory: { capacity: number; available: number } | null = { capacity: 16e9, available: 8e9 };
  clock = 1_700_000_000_000;
  notifications: string[] = [];
  discarded: number[] = [];
  closed: number[] = [];
  injections = 0;

  addTab(partial: Partial<EngineTab> & { id: number; url: string }, page: FakePage = { playingMedia: 0 }): EngineTab {
    const tab: EngineTab = {
      windowId: 1,
      index: this.tabs.length,
      groupId: -1,
      active: false,
      pinned: false,
      audible: false,
      discarded: false,
      title: `Tab ${partial.id}`,
      lastAccessed: this.clock,
      ...partial,
    };
    this.tabs.push(tab);
    this.pages.set(tab.id!, { ...page, pausedByUs: 0 });
    return tab;
  }

  activate(tabId: number): void {
    const target = this.tabs.find((t) => t.id === tabId)!;
    for (const t of this.tabs) if (t.windowId === target.windowId) t.active = t.id === tabId;
  }

  advance(ms: number): void {
    this.clock += ms;
  }

  async queryTabs() {
    return this.tabs.map((t) => ({ ...t }));
  }
  async getTab(tabId: number) {
    const t = this.tabs.find((x) => x.id === tabId);
    return t ? { ...t } : null;
  }
  async hasHostAccess() {
    return this.hostAccess;
  }
  async hasAnyHostAccess() {
    return this.hostAccess;
  }
  async executeInTab<T>(tabId: number, func: () => T): Promise<Array<T | undefined>> {
    this.injections += 1;
    const page = this.pages.get(tabId);
    if (!page || page.blocksScripts) throw new Error('Cannot access contents of the page');
    if (func === (pageSidePause as unknown)) {
      const n = page.playingMedia;
      page.pausedByUs += n;
      page.playingMedia = 0;
      const r: PauseResult = { mediaPaused: n, cooperative: !!page.cooperative, visibility: 'hidden' };
      return [r as T];
    }
    const resumed = page.pausedByUs;
    page.playingMedia += resumed;
    page.pausedByUs = 0;
    const r: ResumeResult = { mediaResumed: resumed, cooperative: !!page.cooperative };
    return [r as T];
  }
  async readMemory() {
    return this.memory;
  }
  async discardTab(tabId: number) {
    const tab = this.tabs.find((t) => t.id === tabId);
    // Like Chrome: the active tab and already-discarded tabs cannot be discarded.
    if (!tab || tab.active || tab.discarded) return false;
    tab.discarded = true;
    this.discarded.push(tabId);
    return true;
  }
  async closeTabs(tabIds: number[]) {
    this.closed.push(...tabIds);
    this.tabs = this.tabs.filter((t) => !tabIds.includes(t.id!));
  }
  async focusTab(tabId: number) {
    this.activate(tabId);
  }
  async notify(_id: string, title: string) {
    this.notifications.push(title);
  }
  async hasActiveDownloads() {
    return false;
  }
  now() {
    return this.clock;
  }
}
