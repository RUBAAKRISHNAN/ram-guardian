import {
  DEFAULT_SETTINGS,
  type DailyCounters,
  type DomainRule,
  type EngineEvent,
  type MemorySample,
  type Settings,
  type TabRule,
  type TabRuntime,
} from '../types';

/** Minimal surface of chrome.storage.StorageArea, so tests can supply an in-memory fake. */
export interface KeyValueArea {
  get(keys: string | string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

export const MAX_EVENTS = 500;
/** 24h of one-minute samples. */
export const MAX_MEMORY_SAMPLES = 1440;
export const DAILY_RETENTION_DAYS = 90;

type LocalSchema = {
  settings: Settings;
  tabRules: Record<string, TabRule>;
  domainRules: Record<string, DomainRule>;
  events: EngineEvent[];
  memory: MemorySample[];
  daily: Record<string, DailyCounters>;
  lastPressureNotice: number;
};

type SessionSchema = {
  runtime: Record<string, TabRuntime>;
};

export class Store {
  constructor(
    private readonly local: KeyValueArea,
    private readonly session: KeyValueArea,
  ) {}

  private async getLocal<K extends keyof LocalSchema>(key: K, fallback: LocalSchema[K]): Promise<LocalSchema[K]> {
    const res = await this.local.get(key);
    return (res[key] as LocalSchema[K] | undefined) ?? fallback;
  }

  private setLocal<K extends keyof LocalSchema>(key: K, value: LocalSchema[K]): Promise<void> {
    return this.local.set({ [key]: value });
  }

  async getSettings(): Promise<Settings> {
    const stored = await this.getLocal('settings', DEFAULT_SETTINGS);
    // Merge so settings added in newer versions get defaults.
    return {
      ...DEFAULT_SETTINGS,
      ...stored,
      memoryThresholds: { ...DEFAULT_SETTINGS.memoryThresholds, ...stored.memoryThresholds },
    };
  }

  async updateSettings(patch: Partial<Settings>): Promise<Settings> {
    const next = { ...(await this.getSettings()), ...patch };
    next.inactivityMinutes = Math.min(1440, Math.max(1, Math.round(next.inactivityMinutes)));
    next.unloadAfterMinutes = Math.min(1440, Math.max(5, Math.round(next.unloadAfterMinutes)));
    await this.setLocal('settings', next);
    return next;
  }

  getTabRules(): Promise<Record<string, TabRule>> {
    return this.getLocal('tabRules', {});
  }
  setTabRules(rules: Record<string, TabRule>): Promise<void> {
    return this.setLocal('tabRules', rules);
  }

  getDomainRules(): Promise<Record<string, DomainRule>> {
    return this.getLocal('domainRules', {});
  }
  setDomainRules(rules: Record<string, DomainRule>): Promise<void> {
    return this.setLocal('domainRules', rules);
  }

  getEvents(): Promise<EngineEvent[]> {
    return this.getLocal('events', []);
  }

  async appendEvents(events: EngineEvent[]): Promise<void> {
    if (events.length === 0) return;
    const existing = await this.getEvents();
    const merged = existing.concat(events);
    await this.setLocal('events', merged.slice(-MAX_EVENTS));
  }

  getMemory(): Promise<MemorySample[]> {
    return this.getLocal('memory', []);
  }

  async appendMemory(sample: MemorySample): Promise<void> {
    const existing = await this.getMemory();
    existing.push(sample);
    await this.setLocal('memory', existing.slice(-MAX_MEMORY_SAMPLES));
  }

  getDaily(): Promise<Record<string, DailyCounters>> {
    return this.getLocal('daily', {});
  }

  async updateDaily(day: string, update: (c: DailyCounters) => DailyCounters): Promise<void> {
    const daily = await this.getDaily();
    daily[day] = update(daily[day] ?? {});
    const keys = Object.keys(daily).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - DAILY_RETENTION_DAYS))) delete daily[k];
    await this.setLocal('daily', daily);
  }

  getLastPressureNotice(): Promise<number> {
    return this.getLocal('lastPressureNotice', 0);
  }
  setLastPressureNotice(t: number): Promise<void> {
    return this.setLocal('lastPressureNotice', t);
  }

  async getRuntime(): Promise<Record<string, TabRuntime>> {
    const res = await this.session.get('runtime');
    return (res.runtime as SessionSchema['runtime'] | undefined) ?? {};
  }
  setRuntime(runtime: Record<string, TabRuntime>): Promise<void> {
    return this.session.set({ runtime });
  }
}

export function dayKey(t: number): string {
  const d = new Date(t);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}
