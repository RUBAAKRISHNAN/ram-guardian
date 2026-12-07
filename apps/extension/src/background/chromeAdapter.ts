import type { BrowserApi, EngineTab } from './engine';
import type { KeyValueArea } from './storage';

function originPattern(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return `${u.protocol}//${u.host}/*`;
  } catch {
    return null;
  }
}

export const chromeBrowser: BrowserApi = {
  async queryTabs() {
    return (await chrome.tabs.query({})) as EngineTab[];
  },
  async getTab(tabId) {
    try {
      return (await chrome.tabs.get(tabId)) as EngineTab;
    } catch {
      return null;
    }
  },
  async hasHostAccess(url) {
    const origin = originPattern(url);
    if (!origin) return false;
    return chrome.permissions.contains({ origins: [origin] });
  },
  async hasAnyHostAccess() {
    return chrome.permissions.contains({ origins: ['https://*/*'] });
  },
  async executeInTab<T>(tabId: number, func: () => T, allFrames: boolean) {
    const results = await chrome.scripting.executeScript({ target: { tabId, allFrames }, func, world: 'ISOLATED' });
    return results.map((r) => r.result as T | undefined);
  },
  async readMemory() {
    if (!chrome.system?.memory) return null;
    const info = await chrome.system.memory.getInfo();
    return { capacity: info.capacity, available: info.availableCapacity };
  },
  async discardTab(tabId) {
    try {
      const t = await chrome.tabs.discard(tabId);
      return !!t;
    } catch {
      return false;
    }
  },
  async closeTabs(tabIds) {
    if (tabIds.length) await chrome.tabs.remove(tabIds);
  },
  async focusTab(tabId) {
    const tab = await chrome.tabs.update(tabId, { active: true });
    if (tab?.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
  },
  async notify(id, title, message) {
    await chrome.notifications.create(id, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
      title,
      message,
      priority: 1,
    });
  },
  async hasActiveDownloads() {
    // `downloads` is an optional permission; without it we cannot see downloads at all.
    if (!(await chrome.permissions.contains({ permissions: ['downloads'] })) || !chrome.downloads) return false;
    const items = await chrome.downloads.search({ state: 'in_progress' });
    return items.length > 0;
  },
  now: () => Date.now(),
};

export const chromeLocal: KeyValueArea = {
  get: (keys) => chrome.storage.local.get(keys),
  set: (items) => chrome.storage.local.set(items),
  remove: (keys) => chrome.storage.local.remove(keys),
};

export const chromeSession: KeyValueArea = {
  get: (keys) => chrome.storage.session.get(keys),
  set: (items) => chrome.storage.session.set(items),
  remove: (keys) => chrome.storage.session.remove(keys),
};
