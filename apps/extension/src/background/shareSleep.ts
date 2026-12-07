import type { ShareSleepTransfer } from '../types';
import type { KeyValueArea } from './storage';

export const SHARE_SLEEP_KEY = 'shareSleepTransfers';
export const SHARE_SLEEP_ALARM = 'rg-share-watch';

export interface ShareStatusReader {
  getTransfer(id: string): Promise<{ transfer: { status: string } }>;
}

export interface ShareSleepAlarms {
  get(name: string): Promise<chrome.alarms.Alarm | undefined>;
  create(name: string, info: chrome.alarms.AlarmCreateInfo): Promise<void>;
  clear(name: string): Promise<boolean>;
}

export class ShareSleepWatcher {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly storage: KeyValueArea,
    private readonly api: ShareStatusReader,
    private readonly alarms: ShareSleepAlarms,
    private readonly notify: (id: string, title: string, message: string) => Promise<void>,
    private readonly reportError: (message: string, error: unknown) => void,
    private readonly now: () => number = Date.now,
  ) {}

  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  async list(): Promise<ShareSleepTransfer[]> {
    return this.exclusive(() => this.readTransfers());
  }

  private async readTransfers(): Promise<ShareSleepTransfer[]> {
    const stored = await this.storage.get(SHARE_SLEEP_KEY);
    return (stored[SHARE_SLEEP_KEY] as ShareSleepTransfer[] | undefined) ?? [];
  }

  track(transfer: Omit<ShareSleepTransfer, 'status'>): Promise<void> {
    return this.exclusive(async () => {
      const entries = await this.readTransfers();
      const existing = entries.filter((entry) => entry.id !== transfer.id);
      existing.push({ ...transfer, status: 'waiting' });
      await this.storage.set({ [SHARE_SLEEP_KEY]: existing.slice(-100) });
      await this.ensureAlarmUnlocked();
    });
  }

  ensureAlarm(): Promise<void> {
    return this.exclusive(() => this.ensureAlarmUnlocked());
  }

  private async ensureAlarmUnlocked(): Promise<void> {
    if (!(await this.readTransfers()).some((entry) => entry.status === 'waiting')) {
      await this.alarms.clear(SHARE_SLEEP_ALARM);
      return;
    }
    if (!(await this.alarms.get(SHARE_SLEEP_ALARM))) {
      await this.alarms.create(SHARE_SLEEP_ALARM, { delayInMinutes: 1, periodInMinutes: 1 });
    }
  }

  check(): Promise<void> {
    return this.exclusive(async () => {
      const entries = await this.readTransfers();
      const checked: ShareSleepTransfer[] = [];
      for (const entry of entries) {
        if (entry.status !== 'waiting') {
          checked.push(entry);
          continue;
        }
        if (new Date(entry.expiresAt).getTime() <= this.now()) {
          checked.push({ ...entry, status: 'expired' });
          continue;
        }
        try {
          const { transfer } = await this.api.getTransfer(entry.id);
          if (transfer.status === 'claimed') {
            const offer = entry.offerSleep && entry.sourceTabIds.length > 0;
            checked.push({ ...entry, status: offer ? 'offer' : 'received' });
            if (offer) {
              try {
                await this.notify(
                  `rg-share-sleep-${entry.id}`,
                  'Tabs received',
                  'Review the original tabs in RAM Guardian. They will stay open unless you choose otherwise.',
                );
              } catch (error) {
                this.reportError(`Could not notify about transfer ${entry.id}`, error);
              }
            }
          } else if (transfer.status === 'expired' || transfer.status === 'revoked') {
            checked.push({ ...entry, status: transfer.status });
          } else {
            checked.push(entry);
          }
        } catch (error) {
          checked.push(entry);
          this.reportError(`Could not check transfer ${entry.id}`, error);
        }
      }
      await this.storage.set({ [SHARE_SLEEP_KEY]: checked.slice(-100) });
      await this.ensureAlarmUnlocked();
    });
  }

  getOffer(id: string): Promise<ShareSleepTransfer | null> {
    return this.exclusive(async () => (await this.readTransfers()).find((entry) => entry.id === id && entry.status === 'offer') ?? null);
  }

  complete(id: string, status: 'managed' | 'dismissed'): Promise<void> {
    return this.exclusive(async () => {
      const entries = await this.readTransfers();
      const entry = entries.find((item) => item.id === id && item.status === 'offer');
      if (!entry) throw new Error('Share & Sleep offer is no longer available');
      await this.storage.set({
        [SHARE_SLEEP_KEY]: entries.map((item) => (item.id === id ? { ...item, status } : item)),
      });
    });
  }
}
