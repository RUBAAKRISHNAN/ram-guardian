import { useCallback, useEffect, useRef, useState } from 'react';
import { send } from '../services/messaging';
import type { Snapshot } from '../types';

const UI_REFRESH_MS = 15_000;

/**
 * Live view of the engine. Refreshes when storage changes or tabs change, plus a slow
 * timer so idle durations stay current while a page is open. Nothing runs when no page is open.
 */
export function useSnapshot() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);

  const refresh = useCallback(async () => {
    if (pending.current) return;
    pending.current = true;
    try {
      setData(await send<Snapshot>({ type: 'getSnapshot' }));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load tabs');
    } finally {
      pending.current = false;
    }
  }, []);

  useEffect(() => {
    void refresh();
    let debounce: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => void refresh(), 150);
    };
    chrome.storage.onChanged.addListener(schedule);
    chrome.tabs.onUpdated.addListener(schedule);
    chrome.tabs.onCreated.addListener(schedule);
    chrome.tabs.onRemoved.addListener(schedule);
    chrome.tabs.onActivated.addListener(schedule);
    const timer = setInterval(() => document.visibilityState === 'visible' && void refresh(), UI_REFRESH_MS);
    return () => {
      clearTimeout(debounce);
      clearInterval(timer);
      chrome.storage.onChanged.removeListener(schedule);
      chrome.tabs.onUpdated.removeListener(schedule);
      chrome.tabs.onCreated.removeListener(schedule);
      chrome.tabs.onRemoved.removeListener(schedule);
      chrome.tabs.onActivated.removeListener(schedule);
    };
  }, [refresh]);

  return { data, error, refresh };
}
