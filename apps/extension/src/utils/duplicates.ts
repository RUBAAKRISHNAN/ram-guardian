import { normalizeUrl } from '@ram-guardian/shared';
import type { TabView } from '../types';

export interface DuplicateGroup {
  key: string;
  tabs: TabView[];
}

/** Groups open tabs by normalized URL. Only http(s) pages count; groups have 2+ tabs. */
export function findDuplicates(tabs: TabView[]): DuplicateGroup[] {
  const groups = new Map<string, TabView[]>();
  for (const tab of tabs) {
    if (!/^https?:/.test(tab.url)) continue;
    const key = normalizeUrl(tab.url);
    const list = groups.get(key) ?? [];
    list.push(tab);
    groups.set(key, list);
  }
  return [...groups.entries()].filter(([, list]) => list.length > 1).map(([key, list]) => ({ key, tabs: list }));
}

export type KeepStrategy = 'newest' | 'oldest';

/** Returns the tab ids to close for a group. Protected, pinned, active and audible tabs are always kept. */
export function tabsToClose(group: DuplicateGroup, strategy: KeepStrategy): number[] {
  const isKept = (t: TabView) => t.active || t.pinned || t.audible || t.state === 'PROTECTED' || t.rule === 'protected' || t.domainProtected;
  // Tab ids increase monotonically within a browser session, so they order tabs by creation.
  const sorted = [...group.tabs].sort((a, b) => a.id - b.id);
  const keeper = strategy === 'newest' ? sorted[sorted.length - 1]! : sorted[0]!;
  // If any tab must be kept anyway, it serves as the survivor.
  const forced = sorted.filter(isKept);
  const survivors = new Set(forced.length ? forced.map((t) => t.id) : [keeper.id]);
  return sorted.filter((t) => !survivors.has(t.id)).map((t) => t.id);
}
