import { useEffect, useState } from 'react';

/** Subscribes to a chrome.storage.local key. Returns `undefined` while loading. */
export function useStorageValue<T>(key: string, fallback: T): T | undefined {
  const [value, setValue] = useState<T | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    chrome.storage.local.get(key).then((res) => alive && setValue((res[key] as T | undefined) ?? fallback));
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && key in changes) setValue((changes[key]!.newValue as T | undefined) ?? fallback);
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => {
      alive = false;
      chrome.storage.onChanged.removeListener(onChange);
    };
    // fallback is intentionally not a dependency: callers pass literals.
  }, [key]);
  return value;
}
