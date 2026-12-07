import { describe, expect, it } from 'vitest';
import type { TabView } from '../types';
import { findDuplicates, tabsToClose } from './duplicates';

function tab(id: number, url: string, extra: Partial<TabView> = {}): TabView {
  return {
    id,
    windowId: 1,
    index: id,
    groupId: -1,
    title: url,
    url,
    favIconUrl: null,
    active: false,
    pinned: false,
    audible: false,
    discarded: false,
    state: 'AUTO_MANAGED',
    reason: '',
    idleMs: 0,
    lastActiveAt: 0,
    rule: null,
    domainProtected: false,
    actions: [],
    ...extra,
  };
}

describe('duplicate detection', () => {
  const tabs = [
    tab(1, 'https://a.com/'),
    tab(2, 'https://A.com?utm_source=x'),
    tab(3, 'https://a.com/page'),
    tab(4, 'chrome://newtab'),
    tab(5, 'chrome://newtab'),
    tab(6, 'https://a.com'),
  ];

  it('groups normalized identical URLs and ignores browser pages', () => {
    const groups = findDuplicates(tabs);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.tabs.map((t) => t.id)).toEqual([1, 2, 6]);
  });

  it('keeps newest or oldest', () => {
    const [g] = findDuplicates(tabs);
    expect(tabsToClose(g!, 'newest')).toEqual([1, 2]);
    expect(tabsToClose(g!, 'oldest')).toEqual([2, 6]);
  });

  it('never closes protected or active tabs', () => {
    const g = { key: 'k', tabs: [tab(1, 'https://b.com', { active: true }), tab(2, 'https://b.com', { rule: 'protected' }), tab(3, 'https://b.com')] };
    expect(tabsToClose(g, 'newest')).toEqual([3]);
  });
});
