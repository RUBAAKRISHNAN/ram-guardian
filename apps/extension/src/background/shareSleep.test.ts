import { describe, expect, it, vi } from 'vitest';
import { MemoryArea } from './testUtils';
import { SHARE_SLEEP_ALARM, ShareSleepWatcher } from './shareSleep';

function setup() {
  const storage = new MemoryArea();
  const alarms = new Map<string, chrome.alarms.Alarm>();
  const alarmApi = {
    get: vi.fn(async (name: string) => alarms.get(name)),
    create: vi.fn(async (name: string) => {
      alarms.set(name, { name, scheduledTime: Date.now() } as chrome.alarms.Alarm);
    }),
    clear: vi.fn(async (name: string) => alarms.delete(name)),
  };
  const notify = vi.fn(async () => undefined);
  const reportError = vi.fn();
  const api = { getTransfer: vi.fn(async () => ({ transfer: { status: 'pending' } })) };
  const watcher = new ShareSleepWatcher(storage, api, alarmApi, notify, reportError, () => 10_000);
  return { storage, alarms, alarmApi, notify, reportError, api, watcher };
}

describe('Share & Sleep status watcher', () => {
  it('persists transfer metadata and schedules an alarm instead of polling', async () => {
    const { watcher, alarms, alarmApi } = setup();
    await watcher.track({
      id: 'transfer-1',
      sourceTabIds: [4, 9],
      expiresAt: new Date(20_000).toISOString(),
      offerSleep: true,
    });

    expect(await watcher.list()).toEqual([
      { id: 'transfer-1', sourceTabIds: [4, 9], expiresAt: new Date(20_000).toISOString(), offerSleep: true, status: 'waiting' },
    ]);
    expect(alarms.has(SHARE_SLEEP_ALARM)).toBe(true);
    expect(alarmApi.create).toHaveBeenCalledOnce();
  });

  it('recovers pending metadata and observes a claim after watcher recreation', async () => {
    const { watcher, storage, alarms, alarmApi, api, notify, reportError } = setup();
    await watcher.track({
      id: 'transfer-1',
      sourceTabIds: [4],
      expiresAt: new Date(20_000).toISOString(),
      offerSleep: true,
    });

    const restarted = new ShareSleepWatcher(storage, api, alarmApi, notify, reportError, () => 10_000);
    await restarted.ensureAlarm();
    expect(alarms.has(SHARE_SLEEP_ALARM)).toBe(true);

    api.getTransfer.mockResolvedValue({ transfer: { status: 'claimed' } });
    await restarted.check();
    expect((await restarted.getOffer('transfer-1'))?.sourceTabIds).toEqual([4]);
  });

  it('does not lose a transfer tracked while an alarm check is in flight', async () => {
    const { watcher, api } = setup();
    await watcher.track({
      id: 'transfer-1',
      sourceTabIds: [4],
      expiresAt: new Date(20_000).toISOString(),
      offerSleep: true,
    });

    let resolveTransfer!: (value: { transfer: { status: string } }) => void;
    api.getTransfer.mockReturnValue(new Promise((resolve) => (resolveTransfer = resolve)));
    const check = watcher.check();
    await vi.waitFor(() => expect(api.getTransfer).toHaveBeenCalledOnce());
    const tracking = watcher.track({
      id: 'transfer-2',
      sourceTabIds: [9],
      expiresAt: new Date(20_000).toISOString(),
      offerSleep: true,
    });

    resolveTransfer({ transfer: { status: 'pending' } });
    await Promise.all([check, tracking]);

    expect((await watcher.list()).map((entry) => entry.id)).toEqual(['transfer-1', 'transfer-2']);
  });

  it('creates an offer only after the backend reports a claim', async () => {
    const { watcher, api, notify, alarms } = setup();
    await watcher.track({
      id: 'transfer-1',
      sourceTabIds: [4],
      expiresAt: new Date(20_000).toISOString(),
      offerSleep: true,
    });
    await watcher.check();
    expect((await watcher.list())[0]?.status).toBe('waiting');
    expect(notify).not.toHaveBeenCalled();

    api.getTransfer.mockResolvedValue({ transfer: { status: 'claimed' } });
    await watcher.check();
    expect((await watcher.getOffer('transfer-1'))?.sourceTabIds).toEqual([4]);
    expect(notify).toHaveBeenCalledOnce();
    expect(alarms.has(SHARE_SLEEP_ALARM)).toBe(false);
  });

  it('keeps the offer available when operating-system notifications are unavailable', async () => {
    const { watcher, api, notify, reportError } = setup();
    await watcher.track({
      id: 'transfer-1',
      sourceTabIds: [4],
      expiresAt: new Date(20_000).toISOString(),
      offerSleep: true,
    });
    api.getTransfer.mockResolvedValue({ transfer: { status: 'claimed' } });
    notify.mockRejectedValue(new Error('notifications unavailable'));

    await watcher.check();

    expect((await watcher.getOffer('transfer-1'))?.id).toBe('transfer-1');
    expect(reportError).toHaveBeenCalledOnce();
  });

  it('does not offer sleeping when disabled or there are no original tabs', async () => {
    const { watcher, api, notify } = setup();
    await watcher.track({
      id: 'transfer-1',
      sourceTabIds: [],
      expiresAt: new Date(20_000).toISOString(),
      offerSleep: true,
    });
    api.getTransfer.mockResolvedValue({ transfer: { status: 'claimed' } });
    await watcher.check();
    expect((await watcher.list())[0]?.status).toBe('received');
    expect(notify).not.toHaveBeenCalled();
  });

  it('expires transfers locally and reports backend failures without dropping pending work', async () => {
    const { watcher, api, reportError, alarms } = setup();
    await watcher.track({
      id: 'expired',
      sourceTabIds: [1],
      expiresAt: new Date(9_000).toISOString(),
      offerSleep: true,
    });
    await watcher.track({
      id: 'offline',
      sourceTabIds: [2],
      expiresAt: new Date(20_000).toISOString(),
      offerSleep: true,
    });
    api.getTransfer.mockRejectedValue(new Error('offline'));
    await watcher.check();
    const entries = await watcher.list();
    expect(entries.find((entry) => entry.id === 'expired')?.status).toBe('expired');
    expect(entries.find((entry) => entry.id === 'offline')?.status).toBe('waiting');
    expect(reportError).toHaveBeenCalledOnce();
    expect(alarms.has(SHARE_SLEEP_ALARM)).toBe(true);
  });

  it('requires an active offer before dismissing or completing it', async () => {
    const { watcher, api } = setup();
    await expect(watcher.complete('missing', 'managed')).rejects.toThrow('no longer available');
    await watcher.track({
      id: 'transfer-1',
      sourceTabIds: [4],
      expiresAt: new Date(20_000).toISOString(),
      offerSleep: true,
    });
    api.getTransfer.mockResolvedValue({ transfer: { status: 'claimed' } });
    await watcher.check();
    await watcher.complete('transfer-1', 'managed');
    expect((await watcher.list())[0]?.status).toBe('managed');
  });
});
