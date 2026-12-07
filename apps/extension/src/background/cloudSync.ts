import type { OptimizationEventInput } from '@ram-guardian/shared';
import { api, getAuth } from '../services/api';
import type { Store } from './storage';

const CURSOR_KEY = 'cloudAnalyticsCursor';
type AnalyticsCursor = number | { t: number; id: string };

/**
 * Uploads optimization event types and numeric counters only — never titles, URLs or tab ids.
 * Runs hourly from an alarm, and only when the user enabled cloud analytics and is signed in.
 */
export async function uploadCloudAnalytics(store: Store): Promise<number> {
  const settings = await store.getSettings();
  if (!settings.cloudAnalytics || !(await getAuth())) return 0;
  const { [CURSOR_KEY]: cursor } = (await chrome.storage.local.get(CURSOR_KEY)) as Record<string, AnalyticsCursor | undefined>;
  const history = await store.getEvents();
  let pending: typeof history;
  if (typeof cursor === 'number') {
    pending = history.filter((event) => event.t > cursor);
  } else if (cursor) {
    const cursorIndex = history.findIndex((event) => event.id === cursor.id);
    pending = cursorIndex >= 0 ? history.slice(cursorIndex + 1) : history.filter((event) => event.t >= cursor.t);
  } else {
    pending = history;
  }
  const events = pending.slice(0, 500);
  if (events.length === 0) return 0;
  const payload: OptimizationEventInput[] = events.map((e) => {
    const metadata: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(e.meta ?? {})) if (typeof v !== 'string' || k === 'mode') metadata[k] = v;
    return { eventType: e.type, timestamp: new Date(e.t).toISOString(), metadata };
  });
  await api.uploadEvents(payload);
  const latest = events[events.length - 1]!;
  await chrome.storage.local.set({ [CURSOR_KEY]: { t: latest.t, id: latest.id } });
  return payload.length;
}
