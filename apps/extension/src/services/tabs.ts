import { isSafeUrl, type TabPayload } from '@ram-guardian/shared';

/** Reads the given tabs (in window/index order) and returns only shareable http(s) entries. */
export async function collectTabs(tabIds: number[]): Promise<{ payload: TabPayload[]; skipped: number }> {
  const tabs = (await Promise.all(tabIds.map((id) => chrome.tabs.get(id).catch(() => null)))).filter(
    (t): t is chrome.tabs.Tab => !!t,
  );
  tabs.sort((a, b) => a.windowId - b.windowId || a.index - b.index);
  const groupIds = [...new Set(tabs.map((t) => t.groupId).filter((g) => g !== undefined && g >= 0))];
  const groups = new Map<number, chrome.tabGroups.TabGroup>();
  for (const id of groupIds) {
    const g = await chrome.tabGroups.get(id).catch(() => null);
    if (g) groups.set(id, g);
  }
  const payload: TabPayload[] = [];
  let skipped = 0;
  for (const t of tabs) {
    const url = t.url ?? '';
    if (!isSafeUrl(url)) {
      skipped += 1;
      continue;
    }
    const g = t.groupId >= 0 ? groups.get(t.groupId) : undefined;
    payload.push({
      title: (t.title ?? '').slice(0, 500),
      url,
      faviconUrl: t.favIconUrl && isSafeUrl(t.favIconUrl) ? t.favIconUrl : null,
      position: payload.length,
      groupName: g ? g.title || `Group (${g.color})` : null,
      groupColor: g?.color ?? null,
      pinned: t.pinned,
    });
  }
  return { payload, skipped };
}

const GROUP_COLORS = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'] as const;

/**
 * Opens URLs after re-validating each one (never trust stored or received data). Restores
 * order, pinned state and tab groups. Page state and sign-ins are NOT restored — only URLs.
 */
export async function openTabs(tabs: TabPayload[], opts: { newWindow?: boolean } = {}): Promise<number> {
  const safe = [...tabs].sort((a, b) => a.position - b.position).filter((t) => isSafeUrl(t.url));
  if (safe.length === 0) return 0;
  let windowId: number | undefined;
  const created: Array<{ id: number; t: TabPayload }> = [];
  if (opts.newWindow) {
    const win = await chrome.windows.create({ url: safe[0]!.url, focused: true });
    windowId = win?.id;
    const first = win?.tabs?.[0];
    if (first?.id !== undefined) created.push({ id: first.id, t: safe[0]! });
  }
  for (const t of opts.newWindow ? safe.slice(1) : safe) {
    const tab = await chrome.tabs.create({ url: t.url, active: false, pinned: !!t.pinned, ...(windowId ? { windowId } : {}) });
    if (tab.id !== undefined) created.push({ id: tab.id, t });
  }
  const byGroup = new Map<string, { color: string | null; ids: number[] }>();
  for (const { id, t } of created) {
    if (!t.groupName || t.pinned) continue;
    const entry = byGroup.get(t.groupName) ?? { color: t.groupColor ?? null, ids: [] };
    entry.ids.push(id);
    byGroup.set(t.groupName, entry);
  }
  for (const [name, { color, ids }] of byGroup) {
    try {
      const groupId = await chrome.tabs.group({ tabIds: ids as [number, ...number[]] });
      const c = GROUP_COLORS.find((x) => x === color);
      await chrome.tabGroups.update(groupId, { title: name, ...(c ? { color: c } : {}) });
    } catch {
      // Grouping is cosmetic; tabs are already open.
    }
  }
  return created.length;
}
