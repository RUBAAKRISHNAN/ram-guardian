import type { OptimizationEventType, OptimizationMode } from '@ram-guardian/shared';
import type {
  EngineEvent,
  ManageResult,
  MemorySample,
  Settings,
  Snapshot,
  TabRule,
  TabRuleValue,
  TabRuntime,
  TabState,
  TabView,
} from '../types';
import { describeActions, pageSidePause, pageSideResume, summarizePause, type PauseResult, type ResumeResult } from './integrations';
import {
  describeProtection,
  effectiveMode,
  idleMs,
  inactivityThresholdMs,
  unloadThresholdMs,
  matchDomainRule,
  protectionReason,
  type PolicyTab,
} from './policy';
import { dayKey, Store } from './storage';

export interface EngineTab extends PolicyTab {
  id?: number;
  windowId: number;
  index: number;
  groupId: number;
  title?: string;
  favIconUrl?: string;
  /** false when Chrome or the page asked not to discard this tab. */
  autoDiscardable?: boolean;
}

/** Adds `extra` to `results`; a later result for the same tab (e.g. unloaded after pausing) replaces the earlier one. */
function mergeResults(results: ManageResult[], extra: ManageResult[]): void {
  for (const r of extra) {
    const i = results.findIndex((x) => x.tabId === r.tabId);
    if (i >= 0) results[i] = r;
    else results.push(r);
  }
}

/** Everything the engine needs from Chrome. The real adapter lives in chromeAdapter.ts. */
export interface BrowserApi {
  queryTabs(): Promise<EngineTab[]>;
  getTab(tabId: number): Promise<EngineTab | null>;
  hasHostAccess(url: string): Promise<boolean>;
  hasAnyHostAccess(): Promise<boolean>;
  executeInTab<T>(tabId: number, func: () => T, allFrames: boolean): Promise<Array<T | undefined>>;
  readMemory(): Promise<{ capacity: number; available: number } | null>;
  discardTab(tabId: number): Promise<boolean>;
  closeTabs(tabIds: number[]): Promise<void>;
  focusTab(tabId: number): Promise<void>;
  notify(id: string, title: string, message: string): Promise<void>;
  hasActiveDownloads(): Promise<boolean>;
  now(): number;
}

export class ProtectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProtectionError';
  }
}

const PRESSURE_NOTICE_INTERVAL_MS = 30 * 60_000;
const GAMING_SAMPLE_INTERVAL_MS = 5 * 60_000;

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Capability-based background activity engine.
 *
 * All state lives in chrome.storage, so a fresh Engine built after a service worker restart
 * continues where the previous one stopped. Mutations are serialized through `exclusive` to
 * avoid lost updates between concurrent tab events.
 */
export class Engine {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly store: Store,
    private readonly browser: BrowserApi,
  ) {}

  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  // ---------------------------------------------------------------- events

  private async record(events: Array<Omit<EngineEvent, 'id' | 't'> & { t?: number }>): Promise<void> {
    if (events.length === 0) return;
    const now = this.browser.now();
    const full = events.map((e) => ({ ...e, id: newId(), t: e.t ?? now }));
    await this.store.appendEvents(full);
    const counts = new Map<OptimizationEventType, number>();
    for (const e of full) counts.set(e.type, (counts.get(e.type) ?? 0) + 1);
    await this.store.updateDaily(dayKey(now), (c) => {
      for (const [type, n] of counts) c[type] = (c[type] ?? 0) + n;
      return c;
    });
  }

  // ---------------------------------------------------------------- tab lifecycle events

  /** chrome.tabs.onActivated */
  onActivated(tabId: number, windowId: number): Promise<void> {
    return this.exclusive(async () => {
      const now = this.browser.now();
      const runtime = await this.store.getRuntime();
      const sameWindow = new Set((await this.browser.queryTabs()).filter((t) => t.windowId === windowId).map((t) => t.id));
      // Whatever was active in this window just became inactive: start its idle clock now.
      for (const [key, rt] of Object.entries(runtime)) {
        if (rt.state === 'ACTIVE' && Number(key) !== tabId && sameWindow.has(Number(key))) {
          rt.lastActiveAt = now;
          rt.state = 'AUTO_MANAGED';
          rt.reason = 'Inactive — waiting for the inactivity threshold';
          rt.actions = [];
        }
      }
      const current = runtime[tabId];
      const wasPaused = current?.state === 'PAUSED';
      runtime[tabId] = this.activeRuntime(now, current);
      await this.store.setRuntime(runtime);
      if (wasPaused) await this.resumeUnlocked(tabId, false);
    });
  }

  private activeRuntime(now: number, prev?: TabRuntime): TabRuntime {
    return {
      lastActiveAt: now,
      state: prev?.state === 'PAUSED' ? 'RESUMING' : 'ACTIVE',
      reason: prev?.state === 'PAUSED' ? 'Resuming paused activity' : 'Active tab',
      actions: prev?.state === 'PAUSED' ? prev.actions : [],
      managedAt: prev?.state === 'PAUSED' ? prev.managedAt : null,
      managedUrl: prev?.state === 'PAUSED' ? prev.managedUrl : null,
    };
  }

  /** chrome.tabs.onUpdated — a navigation reloads the page, so earlier management no longer applies. */
  onUpdated(tabId: number, change: { url?: string; status?: string; audible?: boolean; discarded?: boolean }): Promise<void> {
    return this.exclusive(async () => {
      const runtime = await this.store.getRuntime();
      const rt = runtime[tabId];
      if (!rt) return;
      let dirty = false;
      if (change.url && rt.managedUrl && change.url !== rt.managedUrl && rt.state === 'PAUSED') {
        rt.state = 'AUTO_MANAGED';
        rt.reason = 'Page navigated; previous pause no longer applies';
        rt.actions = [];
        rt.managedAt = null;
        rt.managedUrl = null;
        dirty = true;
      }
      if (change.audible === true && rt.state === 'PAUSED') {
        // Audio started in a paused tab (user or site action) — step back immediately.
        rt.state = 'PROTECTED';
        rt.reason = 'Playing audio';
        rt.actions = [];
        dirty = true;
      }
      if (dirty) await this.store.setRuntime(runtime);
    });
  }

  /** chrome.tabs.onRemoved — reconcile runtime and individual rules. */
  onRemoved(tabId: number): Promise<void> {
    return this.exclusive(async () => {
      const runtime = await this.store.getRuntime();
      if (runtime[tabId]) {
        delete runtime[tabId];
        await this.store.setRuntime(runtime);
      }
      const rules = await this.store.getTabRules();
      if (rules[tabId]) {
        delete rules[tabId];
        await this.store.setTabRules(rules);
      }
    });
  }

  /** chrome.tabs.onReplaced (prerender / discard swaps the id). */
  onReplaced(addedTabId: number, removedTabId: number): Promise<void> {
    return this.exclusive(async () => {
      const runtime = await this.store.getRuntime();
      if (runtime[removedTabId]) {
        runtime[addedTabId] = runtime[removedTabId]!;
        delete runtime[removedTabId];
        await this.store.setRuntime(runtime);
      }
      const rules = await this.store.getTabRules();
      if (rules[removedTabId]) {
        rules[addedTabId] = rules[removedTabId]!;
        delete rules[removedTabId];
        await this.store.setTabRules(rules);
      }
    });
  }

  /**
   * Browser startup: tab ids are reassigned, so re-attach per-tab rules to restored tabs by URL
   * and drop rules whose tab no longer exists. Runtime (session storage) starts empty.
   */
  reconcileOnStartup(browserRestarted: boolean): Promise<void> {
    return this.exclusive(async () => {
      const tabs = await this.browser.queryTabs();
      const rules = await this.store.getTabRules();
      const ids = new Set(tabs.map((t) => t.id).filter((id): id is number => id !== undefined));
      const next: Record<string, TabRule> = {};
      if (browserRestarted) {
        const unclaimed = [...tabs];
        for (const rule of Object.values(rules)) {
          const i = unclaimed.findIndex((t) => t.url === rule.url && t.id !== undefined);
          if (i >= 0) {
            next[unclaimed[i]!.id!] = rule;
            unclaimed.splice(i, 1);
          }
        }
      } else {
        for (const [id, rule] of Object.entries(rules)) if (ids.has(Number(id))) next[id] = rule;
      }
      await this.store.setTabRules(next);

      const runtime = await this.store.getRuntime();
      for (const key of Object.keys(runtime)) if (!ids.has(Number(key))) delete runtime[key];
      const now = this.browser.now();
      for (const tab of tabs) {
        if (tab.id === undefined || runtime[tab.id]) continue;
        runtime[tab.id] = {
          lastActiveAt: tab.active ? now : (tab.lastAccessed ?? now),
          state: tab.active ? 'ACTIVE' : 'AUTO_MANAGED',
          reason: tab.active ? 'Active tab' : 'Inactive — waiting for the inactivity threshold',
          actions: [],
          managedAt: null,
          managedUrl: null,
        };
      }
      await this.store.setRuntime(runtime);
    });
  }

  // ---------------------------------------------------------------- memory

  async sampleMemory(): Promise<MemorySample | null> {
    const info = await this.browser.readMemory();
    if (!info || info.capacity <= 0) return null;
    const sample: MemorySample = {
      t: this.browser.now(),
      capacity: info.capacity,
      available: info.available,
      utilization: Math.round((1 - info.available / info.capacity) * 1000) / 10,
    };
    await this.store.appendMemory(sample);
    await this.store.updateDaily(dayKey(sample.t), (c) => {
      const n = (c.memorySamples ?? 0) + 1;
      c.memoryAvg = Math.round((((c.memoryAvg ?? 0) * (n - 1) + sample.utilization) / n) * 10) / 10;
      c.memoryMax = Math.max(c.memoryMax ?? 0, sample.utilization);
      c.memorySamples = n;
      return c;
    });
    return sample;
  }

  private async latestMemory(): Promise<MemorySample | null> {
    const samples = await this.store.getMemory();
    return samples[samples.length - 1] ?? null;
  }

  // ---------------------------------------------------------------- periodic evaluation

  /** Runs on the chrome.alarms tick. Never loops; one pass and done. */
  tick(): Promise<{ mode: OptimizationMode; managed: ManageResult[] }> {
    return this.exclusive(async () => {
      const settings = await this.store.getSettings();
      const now = this.browser.now();
      const last = await this.latestMemory();
      const sampleDue = !settings.gamingMode || !last || now - last.t >= GAMING_SAMPLE_INTERVAL_MS;
      const memory = sampleDue ? await this.sampleMemory() : last;
      const mode = effectiveMode(settings, memory?.utilization ?? null);

      if (memory) await this.maybeNotifyPressure(settings, memory, mode);
      const tabs = await this.browser.queryTabs();
      await this.store.updateDaily(dayKey(now), (c) => ({ ...c, tabsMax: Math.max(c.tabsMax ?? 0, tabs.length) }));

      if (!settings.autoManage && !settings.gamingMode) return { mode, managed: [] };
      const threshold = inactivityThresholdMs(settings, mode);
      const managed = await this.sweep(tabs, settings, mode, threshold, false);
      if (settings.autoUnload) managed.push(...(await this.unloadIdle(settings, unloadThresholdMs(settings, mode))));
      return { mode, managed };
    });
  }

  private async maybeNotifyPressure(settings: Settings, memory: MemorySample, mode: OptimizationMode): Promise<void> {
    if (mode !== 'EMERGENCY' || !settings.pressureNotifications) return;
    if (memory.utilization < settings.memoryThresholds.emergency) return;
    const lastNotice = await this.store.getLastPressureNotice();
    if (memory.t - lastNotice < PRESSURE_NOTICE_INTERVAL_MS) return;
    await this.store.setLastPressureNotice(memory.t);
    await this.record([{ type: 'memory_pressure', message: `System memory at ${memory.utilization}%`, meta: { utilization: memory.utilization } }]);
    await this.browser.notify(
      'rg-pressure',
      'High memory pressure',
      `System memory is at ${memory.utilization}%. Open RAM Guardian to review optional memory-saving actions.`,
    );
  }

  /**
   * Applies management to every eligible inactive tab whose idle time passed `threshold`.
   * `threshold` 0 means "all eligible inactive tabs now" (Optimize Now / Gaming Mode).
   */
  private async sweep(
    tabs: EngineTab[],
    settings: Settings,
    mode: OptimizationMode,
    threshold: number,
    manual: boolean,
  ): Promise<ManageResult[]> {
    const now = this.browser.now();
    const runtime = await this.store.getRuntime();
    const results: ManageResult[] = [];
    for (const tab of tabs) {
      if (tab.id === undefined) continue;
      const rt = runtime[tab.id];
      if (rt && (rt.state === 'PAUSED' || rt.managedAt !== null)) continue; // already handled
      if (rt?.state === 'UNSUPPORTED' && rt.managedUrl === tab.url) continue; // don't retry the same page
      if (idleMs(tab, rt?.lastActiveAt, now) < threshold) continue;
      const result = await this.manageUnlocked(tab.id, { settings, mode, manual, override: false });
      if (result) results.push(result);
    }
    return results;
  }

  // ---------------------------------------------------------------- management

  private async manageUnlocked(
    tabId: number,
    opts: { settings: Settings; mode: OptimizationMode; manual: boolean; override: boolean },
  ): Promise<ManageResult | null> {
    // Re-read the tab and rules immediately before acting: protection may have changed.
    const tab = await this.browser.getTab(tabId);
    if (!tab || tab.id === undefined) return null;
    const rules = await this.store.getTabRules();
    const domainRules = await this.store.getDomainRules();
    const reason = protectionReason(tab, { settings: opts.settings, tabRule: rules[tabId], domainRules });
    const runtime = await this.store.getRuntime();
    const now = this.browser.now();
    const rt: TabRuntime = runtime[tabId] ?? {
      lastActiveAt: tab.lastAccessed ?? now,
      state: 'AUTO_MANAGED',
      reason: '',
      actions: [],
      managedAt: null,
      managedUrl: null,
    };
    const save = async (state: TabState, why: string, actions: string[] = []): Promise<ManageResult> => {
      rt.state = state;
      rt.reason = why;
      rt.actions = actions;
      runtime[tabId] = rt;
      await this.store.setRuntime(runtime);
      return { tabId, state, reason: why };
    };

    const overridable = reason === 'user-tab' || reason === 'user-domain' || reason === 'pinned';
    if (reason === 'active') return save('ACTIVE', 'Active tab');
    if (reason === 'unsupported-scheme') {
      rt.managedUrl = tab.url ?? null;
      return save('UNSUPPORTED', describeProtection(reason));
    }
    if (reason === 'discarded') return save('UNSUPPORTED', describeProtection(reason));
    if (reason && !(opts.manual && opts.override && overridable)) {
      if (opts.manual) throw new ProtectionError(`${describeProtection(reason)}. Confirm to override.`);
      return save('PROTECTED', describeProtection(reason));
    }

    const url = tab.url ?? '';
    if (!(await this.browser.hasHostAccess(url))) {
      rt.managedAt = now;
      rt.managedUrl = url;
      const why = 'Chrome native background throttling only — grant website access to pause media';
      const result = await save('AUTO_MANAGED', why);
      await this.record([{ type: 'tab_auto_managed', message: `${tab.title ?? url}: ${why}`, tabId }]);
      return result;
    }

    let frames: Array<PauseResult | undefined>;
    try {
      frames = await this.browser.executeInTab(tabId, pageSidePause, opts.mode === 'AGGRESSIVE' || opts.mode === 'EMERGENCY');
    } catch (err) {
      rt.managedUrl = url;
      const why = `Website does not allow management (${err instanceof Error ? err.message : 'injection failed'}); left running`;
      const result = await save('UNSUPPORTED', why);
      await this.record([{ type: 'tab_unsupported', message: `${tab.title ?? url}: ${why}`, tabId }]);
      return result;
    }

    const actions = summarizePause(frames);
    rt.managedAt = now;
    rt.managedUrl = url;
    if (actions.length === 0) {
      const why = 'No pausable activity found; Chrome native background throttling applies';
      const result = await save('AUTO_MANAGED', why);
      await this.record([{ type: 'tab_auto_managed', message: `${tab.title ?? url}: ${why}`, tabId }]);
      return result;
    }
    const why = `Paused: ${describeActions(actions)}`;
    const result = await save('PAUSED', why, actions);
    await this.record([
      { type: opts.manual ? 'manual_pause' : 'tab_paused', message: `${tab.title ?? url}: ${why}`, tabId, meta: { mode: opts.mode } },
    ]);
    return result;
  }

  private async resumeUnlocked(tabId: number, manual: boolean): Promise<ManageResult | null> {
    const runtime = await this.store.getRuntime();
    const rt = runtime[tabId];
    if (!rt) return null;
    const tab = await this.browser.getTab(tabId);
    if (!tab) return null;
    const hadPause = rt.actions.length > 0;
    rt.state = 'RESUMING';
    await this.store.setRuntime(runtime);

    let resumed = 0;
    if (hadPause && tab.url === rt.managedUrl) {
      try {
        const frames = await this.browser.executeInTab<ResumeResult>(tabId, pageSideResume, true);
        resumed = frames.reduce((n, f) => n + (f?.mediaResumed ?? 0), 0);
      } catch {
        // Page went away or access was revoked; nothing left to resume.
      }
    }
    rt.state = tab.active ? 'ACTIVE' : 'AUTO_MANAGED';
    rt.reason = tab.active ? 'Active tab' : 'Resumed — will be managed again after the inactivity threshold';
    rt.actions = [];
    rt.managedAt = null;
    rt.managedUrl = null;
    if (!tab.active) rt.lastActiveAt = this.browser.now();
    await this.store.setRuntime(runtime);
    if (hadPause) {
      await this.record([
        {
          type: manual ? 'manual_resume' : 'tab_resumed',
          message: `${tab.title ?? tab.url}: resumed${resumed ? ` ${resumed} media element${resumed === 1 ? '' : 's'}` : ''}`,
          tabId,
        },
      ]);
    }
    return { tabId, state: rt.state, reason: rt.reason };
  }

  // ---------------------------------------------------------------- user actions

  /** Manual "Pause Now". Protected tabs require explicit override confirmation. */
  pauseTabs(tabIds: number[], override = false): Promise<ManageResult[]> {
    return this.exclusive(async () => {
      const settings = await this.store.getSettings();
      const memory = await this.latestMemory();
      const mode = effectiveMode(settings, memory?.utilization ?? null);
      const results: ManageResult[] = [];
      for (const id of tabIds) {
        const r = await this.manageUnlocked(id, { settings, mode, manual: true, override });
        if (r) results.push(r);
      }
      return results;
    });
  }

  resumeTabs(tabIds: number[]): Promise<ManageResult[]> {
    return this.exclusive(async () => {
      const results: ManageResult[] = [];
      for (const id of tabIds) {
        const r = await this.resumeUnlocked(id, true);
        if (r) results.push(r);
      }
      return results;
    });
  }

  /** Applies supported management to claimed originals without bypassing any protection rule. */
  manageShareOriginals(tabIds: number[]): Promise<ManageResult[]> {
    return this.exclusive(async () => {
      const settings = await this.store.getSettings();
      const memory = await this.latestMemory();
      const mode = effectiveMode(settings, memory?.utilization ?? null);
      const results: ManageResult[] = [];
      for (const id of tabIds) {
        const result = await this.manageUnlocked(id, { settings, mode, manual: false, override: false });
        if (result) results.push(result);
      }
      return results;
    });
  }

  optimizeNow(): Promise<ManageResult[]> {
    return this.exclusive(async () => {
      const settings = await this.store.getSettings();
      const memory = (await this.sampleMemory()) ?? (await this.latestMemory());
      const mode = effectiveMode(settings, memory?.utilization ?? null);
      const tabs = await this.browser.queryTabs();
      const results = await this.sweep(tabs, settings, mode, 0, false);
      // With unloading enabled, "Optimize Now" also frees memory: every idle, unprotected tab is unloaded.
      if (settings.autoUnload) mergeResults(results, await this.unloadIdle(settings, 0));
      await this.record([{ type: 'optimize_now', message: `Optimize Now processed ${results.length} tab(s)`, meta: { count: results.length } }]);
      return results;
    });
  }

  setGamingMode(enabled: boolean): Promise<ManageResult[]> {
    return this.exclusive(async () => {
      const settings = await this.store.updateSettings({ gamingMode: enabled });
      await this.record([{ type: enabled ? 'gaming_mode_on' : 'gaming_mode_off', message: `Gaming Mode ${enabled ? 'enabled' : 'disabled'}` }]);
      if (!enabled) return [];
      const memory = await this.latestMemory();
      const mode = effectiveMode(settings, memory?.utilization ?? null);
      const results = await this.sweep(await this.browser.queryTabs(), settings, mode, 0, false);
      if (settings.autoUnload) mergeResults(results, await this.unloadIdle(settings, 0));
      return results;
    });
  }

  setTabRule(tabIds: number[], rule: TabRuleValue | null): Promise<void> {
    return this.exclusive(async () => {
      const rules = await this.store.getTabRules();
      for (const id of tabIds) {
        if (rule === null) delete rules[id];
        else {
          const tab = await this.browser.getTab(id);
          if (tab) rules[id] = { rule, url: tab.url ?? '', createdAt: this.browser.now() };
        }
      }
      await this.store.setTabRules(rules);
      for (const id of tabIds) {
        const runtime = await this.store.getRuntime();
        const rt = runtime[id];
        if (!rt) continue;
        if (rule === 'protected' && rt.state === 'PAUSED') {
          // A tab the user just protected must not stay paused.
          await this.resumeUnlocked(id, true);
        } else if (rule !== 'protected' && rt.state === 'PROTECTED') {
          rt.state = 'AUTO_MANAGED';
          rt.managedAt = null;
          rt.reason = 'Inactive — waiting for the inactivity threshold';
          await this.store.setRuntime(runtime);
        }
      }
    });
  }

  setDomainRule(pattern: string, protect: boolean): Promise<void> {
    return this.exclusive(async () => {
      const rules = await this.store.getDomainRules();
      if (protect) rules[pattern] = { pattern, createdAt: this.browser.now() };
      else delete rules[pattern];
      await this.store.setDomainRules(rules);
      if (!protect) return;
      // Resume any paused tab on the newly protected website.
      const runtime = await this.store.getRuntime();
      for (const tab of await this.browser.queryTabs()) {
        if (tab.id !== undefined && runtime[tab.id]?.state === 'PAUSED' && matchDomainRule(tab.url, { [pattern]: rules[pattern]! })) {
          await this.resumeUnlocked(tab.id, true);
        }
      }
    });
  }

  /**
   * Automatic unloading (only when the user turned on `autoUnload`). Discarding is what actually frees a
   * tab's memory: the renderer is released and the tab reloads when opened. Skips the active tab, protected
   * tabs (pinned, audio, rules), tabs Chrome marks non-discardable, non-web pages, and download pages while
   * downloads run. Caller holds the lock.
   */
  private async unloadIdle(settings: Settings, threshold: number): Promise<ManageResult[]> {
    const rules = await this.store.getTabRules();
    const domainRules = await this.store.getDomainRules();
    const runtime = await this.store.getRuntime();
    const downloads = await this.browser.hasActiveDownloads();
    const now = this.browser.now();
    const results: ManageResult[] = [];
    for (const tab of await this.browser.queryTabs()) {
      if (tab.id === undefined || tab.autoDiscardable === false) continue;
      if (protectionReason(tab, { settings, tabRule: rules[tab.id], domainRules })) continue;
      if (idleMs(tab, runtime[tab.id]?.lastActiveAt, now) < threshold) continue;
      if (downloads && tab.url && /download/i.test(tab.url)) continue;
      if (await this.browser.discardTab(tab.id)) {
        results.push({ tabId: tab.id, state: 'UNLOADED', reason: describeProtection('discarded') });
      }
    }
    if (results.length) {
      await this.record([{ type: 'tabs_unloaded', message: `Unloaded ${results.length} idle tab(s) to free memory`, meta: { count: results.length } }]);
    }
    return results;
  }

  /**
   * Optional memory-saving action: unload (discard) tabs. Only ever runs on explicit,
   * confirmed user request — never automatically — and skips protected tabs.
   */
  unloadTabs(tabIds: number[], confirmed: boolean): Promise<number> {
    return this.exclusive(async () => {
      if (!confirmed) throw new ProtectionError('Unloading tabs requires confirmation');
      const settings = await this.store.getSettings();
      const rules = await this.store.getTabRules();
      const domainRules = await this.store.getDomainRules();
      const downloads = await this.browser.hasActiveDownloads();
      let count = 0;
      for (const id of tabIds) {
        const tab = await this.browser.getTab(id);
        if (!tab) continue;
        if (protectionReason(tab, { settings, tabRule: rules[id], domainRules })) continue;
        // Downloads continue without their tab, but stay conservative while any are running.
        if (downloads && tab.url && /download/i.test(tab.url)) continue;
        if (await this.browser.discardTab(id)) count += 1;
      }
      if (count > 0) await this.record([{ type: 'tabs_unloaded', message: `Unloaded ${count} tab(s) at your request`, meta: { count } }]);
      return count;
    });
  }

  closeTabs(tabIds: number[], confirmed: boolean): Promise<number> {
    return this.exclusive(async () => {
      if (!confirmed) throw new ProtectionError('Closing tabs requires confirmation');
      const tabs = await Promise.all(tabIds.map((id) => this.browser.getTab(id)));
      const ids = tabs.filter((t): t is EngineTab => !!t && t.id !== undefined).map((t) => t.id!);
      await this.browser.closeTabs(ids);
      if (ids.length) await this.record([{ type: 'duplicates_closed', message: `Closed ${ids.length} duplicate tab(s)`, meta: { count: ids.length } }]);
      return ids.length;
    });
  }

  /** After website access is granted, tabs that were only natively throttled become eligible again. */
  resetNativeOnly(): Promise<void> {
    return this.exclusive(async () => {
      const runtime = await this.store.getRuntime();
      for (const rt of Object.values(runtime)) {
        if (rt.state === 'AUTO_MANAGED' && rt.managedAt !== null && rt.actions.length === 0) rt.managedAt = null;
        if (rt.state === 'UNSUPPORTED') rt.managedUrl = null;
      }
      await this.store.setRuntime(runtime);
    });
  }

  focusTab(tabId: number): Promise<void> {
    return this.browser.focusTab(tabId);
  }

  updateSettings(patch: Partial<Settings>): Promise<Settings> {
    return this.exclusive(async () => {
      const before = await this.store.getSettings();
      const after = await this.store.updateSettings(patch);
      if (patch.mode && patch.mode !== before.mode) {
        await this.record([{ type: 'mode_changed', message: `Optimization mode set to ${patch.mode}`, meta: { mode: patch.mode } }]);
      }
      return after;
    });
  }

  // ---------------------------------------------------------------- read model

  async snapshot(): Promise<Snapshot> {
    const [tabs, settings, rules, domainRules, runtime, memory, hostAccess] = await Promise.all([
      this.browser.queryTabs(),
      this.store.getSettings(),
      this.store.getTabRules(),
      this.store.getDomainRules(),
      this.store.getRuntime(),
      this.latestMemory(),
      this.browser.hasAnyHostAccess(),
    ]);
    const now = this.browser.now();
    const views: TabView[] = [];
    for (const tab of tabs) {
      if (tab.id === undefined) continue;
      const rt = runtime[tab.id];
      const reason = protectionReason(tab, { settings, tabRule: rules[tab.id], domainRules });
      let state: TabState;
      let why: string;
      if (reason === 'active') {
        state = rt?.state === 'RESUMING' ? 'RESUMING' : 'ACTIVE';
        why = rt?.state === 'RESUMING' ? rt.reason : 'Active tab';
      } else if (reason === 'discarded') {
        state = 'UNLOADED';
        why = describeProtection(reason);
      } else if (reason === 'unsupported-scheme') {
        state = 'UNSUPPORTED';
        why = describeProtection(reason);
      } else if (reason && rt?.state !== 'PAUSED') {
        state = 'PROTECTED';
        why = describeProtection(reason);
      } else if (rt) {
        state = rt.state === 'ACTIVE' ? 'AUTO_MANAGED' : rt.state;
        why = rt.state === 'ACTIVE' ? 'Inactive — waiting for the inactivity threshold' : rt.reason;
      } else {
        state = 'AUTO_MANAGED';
        why = settings.autoManage ? 'Inactive — waiting for the inactivity threshold' : 'Automatic management is off';
      }
      const lastActiveAt = tab.active ? now : (rt?.lastActiveAt ?? tab.lastAccessed ?? now);
      views.push({
        id: tab.id,
        windowId: tab.windowId,
        index: tab.index,
        groupId: tab.groupId,
        title: tab.title || tab.url || 'Untitled',
        url: tab.url || tab.pendingUrl || '',
        favIconUrl: tab.favIconUrl || null,
        active: tab.active,
        pinned: tab.pinned,
        audible: !!tab.audible,
        discarded: !!tab.discarded,
        state,
        reason: why,
        idleMs: idleMs(tab, rt?.lastActiveAt, now),
        lastActiveAt,
        rule: rules[tab.id]?.rule ?? null,
        domainProtected: matchDomainRule(tab.url, domainRules) !== null,
        actions: rt?.state === 'PAUSED' ? rt.actions : [],
      });
    }
    const count = (s: TabState) => views.filter((v) => v.state === s).length;
    return {
      tabs: views,
      settings,
      memory,
      hostAccess,
      effectiveMode: effectiveMode(settings, memory?.utilization ?? null),
      counts: {
        total: views.length,
        active: count('ACTIVE') + count('RESUMING'),
        managed: views.filter((v) => v.state === 'AUTO_MANAGED' && runtime[v.id]?.managedAt).length + count('PAUSED'),
        paused: count('PAUSED'),
        protected: count('PROTECTED'),
        unsupported: count('UNSUPPORTED'),
        unloaded: count('UNLOADED'),
      },
    };
  }
}
