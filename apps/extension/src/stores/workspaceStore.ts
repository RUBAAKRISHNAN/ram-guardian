import { workspaceExportSchema, type TabPayload, type WorkspaceExport } from '@ram-guardian/shared';
import { api, getAuth } from '../services/api';
import type { LocalWorkspace, Settings } from '../types';

const KEY = 'workspaces';

function id(): string {
  return crypto.randomUUID();
}

function toLocalTabs(tabs: TabPayload[]): LocalWorkspace['tabs'] {
  return tabs.map((t, i) => ({
    title: t.title,
    url: t.url,
    faviconUrl: t.faviconUrl ?? null,
    position: i,
    groupName: t.groupName ?? null,
    groupColor: t.groupColor ?? null,
    pinned: !!t.pinned,
  }));
}

export async function listWorkspaces(): Promise<LocalWorkspace[]> {
  const res = (await chrome.storage.local.get(KEY)) as { workspaces?: LocalWorkspace[] };
  return res.workspaces ?? [];
}

async function save(list: LocalWorkspace[]): Promise<void> {
  await chrome.storage.local.set({ [KEY]: list });
}

async function cloudEnabled(): Promise<boolean> {
  const { settings } = (await chrome.storage.local.get('settings')) as { settings?: Settings };
  return !!settings?.cloudWorkspaces && !!(await getAuth());
}

/** Pushes one workspace to the backend; failures leave the local copy intact. */
async function pushRemote(ws: LocalWorkspace): Promise<LocalWorkspace> {
  if (!(await cloudEnabled())) return ws;
  const res = ws.remoteId ? await api.updateWorkspace(ws.remoteId, ws.name, ws.tabs) : await api.createWorkspace(ws.name, ws.tabs);
  return { ...ws, remoteId: res.workspace.id };
}

export async function createWorkspace(name: string, tabs: TabPayload[]): Promise<{ ws: LocalWorkspace; syncError?: string }> {
  const now = new Date().toISOString();
  let ws: LocalWorkspace = { id: id(), name: name.trim(), tabs: toLocalTabs(tabs), createdAt: now, updatedAt: now, remoteId: null };
  await save([...(await listWorkspaces()), ws]);
  try {
    ws = await pushRemote(ws);
    await save((await listWorkspaces()).map((w) => (w.id === ws.id ? ws : w)));
    return { ws };
  } catch (e) {
    return { ws, syncError: e instanceof Error ? e.message : 'Sync failed' };
  }
}

export async function updateWorkspace(wsId: string, patch: { name?: string; tabs?: TabPayload[] }): Promise<{ syncError?: string }> {
  const list = await listWorkspaces();
  const current = list.find((w) => w.id === wsId);
  if (!current) throw new Error('Workspace not found');
  let next: LocalWorkspace = {
    ...current,
    name: patch.name?.trim() || current.name,
    tabs: patch.tabs ? toLocalTabs(patch.tabs) : current.tabs,
    updatedAt: new Date().toISOString(),
  };
  await save(list.map((w) => (w.id === wsId ? next : w)));
  try {
    next = await pushRemote(next);
    await save((await listWorkspaces()).map((w) => (w.id === wsId ? next : w)));
    return {};
  } catch (e) {
    return { syncError: e instanceof Error ? e.message : 'Sync failed' };
  }
}

export async function deleteWorkspace(wsId: string): Promise<{ syncError?: string }> {
  const list = await listWorkspaces();
  const target = list.find((w) => w.id === wsId);
  await save(list.filter((w) => w.id !== wsId));
  if (target?.remoteId && (await cloudEnabled())) {
    try {
      await api.deleteWorkspace(target.remoteId);
    } catch (e) {
      return { syncError: e instanceof Error ? e.message : 'Sync failed' };
    }
  }
  return {};
}

/** Two-way merge: pull remote workspaces that are not local, push local ones that are not remote. */
export async function syncWorkspaces(): Promise<{ pulled: number; pushed: number }> {
  if (!(await cloudEnabled())) throw new Error('Enable cloud workspace sync and sign in first');
  const firstPage = await api.listWorkspaces(1);
  const remoteById = new Map(firstPage.items.map((item) => [item.id, item]));
  const pageCount = Math.ceil(firstPage.total / firstPage.pageSize);
  for (let page = 2; page <= pageCount; page++) {
    for (const item of (await api.listWorkspaces(page)).items) remoteById.set(item.id, item);
  }
  const remote = [...remoteById.values()];
  let list = await listWorkspaces();
  const knownRemote = new Set(list.map((w) => w.remoteId).filter(Boolean));
  let pulled = 0;
  for (const item of remote) {
    if (knownRemote.has(item.id)) continue;
    const { workspace } = await api.getWorkspace(item.id);
    list.push({
      id: id(),
      name: workspace.name,
      tabs: toLocalTabs(workspace.tabs),
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
      remoteId: workspace.id,
    });
    pulled += 1;
  }
  const remoteIds = new Set(remote.map((r) => r.id));
  let pushed = 0;
  const next: LocalWorkspace[] = [];
  for (const ws of list) {
    if (!ws.remoteId || !remoteIds.has(ws.remoteId)) {
      const res = await api.createWorkspace(ws.name, ws.tabs);
      next.push({ ...ws, remoteId: res.workspace.id });
      pushed += 1;
    } else next.push(ws);
  }
  list = next;
  await save(list);
  return { pulled, pushed };
}

export function exportWorkspaces(list: LocalWorkspace[]): WorkspaceExport {
  return {
    format: 'ram-guardian-workspaces',
    version: 1,
    exportedAt: new Date().toISOString(),
    workspaces: list.map((w) => ({ name: w.name, tabs: w.tabs })),
  };
}

/** Validates an import file with the shared schema (rejects unsafe URLs) and appends it. */
export async function importWorkspaces(raw: unknown): Promise<number> {
  const parsed = workspaceExportSchema.safeParse(raw);
  if (!parsed.success) throw new Error('This file is not a valid RAM Guardian workspace export');
  const now = new Date().toISOString();
  const imported: LocalWorkspace[] = parsed.data.workspaces.map((w) => ({
    id: id(),
    name: w.name,
    tabs: toLocalTabs(w.tabs),
    createdAt: now,
    updatedAt: now,
    remoteId: null,
  }));
  await save([...(await listWorkspaces()), ...imported]);
  return imported.length;
}
