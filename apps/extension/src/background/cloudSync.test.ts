import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryArea } from './testUtils';
import { Store } from './storage';

vi.mock('../services/api', () => ({
  api: { uploadEvents: vi.fn(async () => ({ accepted: 1 })) },
  getAuth: vi.fn(async () => ({
    token: 'test-token',
    expiresAt: new Date(60_000).toISOString(),
    user: { id: 'user-id', name: 'Test', email: 'test@example.test', createdAt: new Date(0).toISOString() },
    deviceId: null,
  })),
}));

import { api } from '../services/api';
import { uploadCloudAnalytics } from './cloudSync';

describe('cloud analytics cursor', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('does not drop later events sharing the last uploaded timestamp', async () => {
    const local = new MemoryArea();
    vi.stubGlobal('chrome', { storage: { local } });
    const store = new Store(local, new MemoryArea());
    await store.updateSettings({ cloudAnalytics: true });

    await store.appendEvents([{ id: 'event-1', t: 10_000, type: 'tab_paused', message: 'first' }]);
    await uploadCloudAnalytics(store);
    await store.appendEvents([{ id: 'event-2', t: 10_000, type: 'tab_resumed', message: 'second' }]);

    expect(await uploadCloudAnalytics(store)).toBe(1);
    expect(api.uploadEvents).toHaveBeenLastCalledWith([
      { eventType: 'tab_resumed', timestamp: new Date(10_000).toISOString(), metadata: {} },
    ]);
  });
});
