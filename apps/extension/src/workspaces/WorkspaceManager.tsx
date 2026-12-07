import { isSafeUrl } from '@ram-guardian/shared';
import { Cloud, Download, FolderOpen, FolderPlus, MoreHorizontal, Pencil, RefreshCw, RotateCcw, Send, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Favicon } from '../components/common';
import { useToast } from '../components/Toast';
import { Badge, Button, Card, CardHeader, ConfirmDialog, Dialog, Dropdown, EmptyState, Input, Notice, Spinner } from '../components/ui';
import { navigate } from '../hooks/useRoute';
import { useStorageValue } from '../hooks/useStorage';
import { send } from '../services/messaging';
import { collectTabs, openTabs } from '../services/tabs';
import {
  createWorkspace,
  deleteWorkspace,
  exportWorkspaces,
  importWorkspaces,
  syncWorkspaces,
  updateWorkspace,
} from '../stores/workspaceStore';
import type { LocalWorkspace, Settings, Snapshot } from '../types';
import { formatRelative } from '../utils/format';

type DialogState =
  | { kind: 'create' }
  | { kind: 'rename'; ws: LocalWorkspace }
  | { kind: 'delete'; ws: LocalWorkspace }
  | { kind: 'restore'; ws: LocalWorkspace }
  | { kind: 'view'; ws: LocalWorkspace }
  | null;

export function WorkspaceManager() {
  const workspaces = useStorageValue<LocalWorkspace[]>('workspaces', []);
  const settings = useStorageValue<Settings | null>('settings', null);
  const toast = useToast();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [name, setName] = useState('');
  const [scope, setScope] = useState<'window' | 'all'>('window');
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const close = () => {
    setDialog(null);
    setName('');
  };

  const guard = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const create = () =>
    guard(async () => {
      const snap = await send<Snapshot>({ type: 'getSnapshot' });
      const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null);
      const ids = snap.tabs.filter((t) => scope === 'all' || t.windowId === win?.id).map((t) => t.id);
      const { payload, skipped } = await collectTabs(ids);
      if (!payload.length) throw new Error('No web pages to save in this scope');
      const { syncError } = await createWorkspace(name, payload);
      toast.success(`Saved ${payload.length} tab(s)${skipped ? ` (skipped ${skipped} browser page(s))` : ''}`);
      if (syncError) toast.error(`Saved locally; cloud sync failed: ${syncError}`);
      close();
    });

  const rename = (ws: LocalWorkspace) =>
    guard(async () => {
      const { syncError } = await updateWorkspace(ws.id, { name });
      if (syncError) toast.error(`Renamed locally; cloud sync failed: ${syncError}`);
      else toast.success('Workspace renamed');
      close();
    });

  const replaceWithCurrent = (ws: LocalWorkspace) =>
    guard(async () => {
      const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'], populate: true });
      const { payload } = await collectTabs((win.tabs ?? []).map((t) => t.id!).filter(Boolean));
      if (!payload.length) throw new Error('The current window has no web pages');
      const { syncError } = await updateWorkspace(ws.id, { tabs: payload });
      toast.success(`Updated “${ws.name}” with ${payload.length} tab(s) from the current window`);
      if (syncError) toast.error(`Cloud sync failed: ${syncError}`);
    });

  const restore = (ws: LocalWorkspace, newWindow: boolean) =>
    guard(async () => {
      const n = await openTabs(ws.tabs, { newWindow });
      toast.success(`Restored ${n} tab(s) from “${ws.name}”`);
      close();
    });

  const remove = (ws: LocalWorkspace) =>
    guard(async () => {
      const { syncError } = await deleteWorkspace(ws.id);
      toast.success(`Deleted “${ws.name}”`);
      if (syncError) toast.error(`Cloud copy not deleted: ${syncError}`);
      close();
    });

  const doExport = () => {
    const blob = new Blob([JSON.stringify(exportWorkspaces(workspaces ?? []), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ram-guardian-workspaces-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const doImport = (file: File) =>
    guard(async () => {
      if (file.size > 5 * 1024 * 1024) throw new Error('File is too large');
      const n = await importWorkspaces(JSON.parse(await file.text()));
      toast.success(`Imported ${n} workspace(s)`);
    });

  if (!workspaces) return <Spinner />;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          icon={<FolderOpen className="h-4 w-4" />}
          title="Workspaces"
          subtitle="Saved sets of tabs you can restore or share"
          actions={
            <>
              {settings?.cloudWorkspaces && (
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<RefreshCw className="h-3.5 w-3.5" />}
                  loading={busy}
                  onClick={() =>
                    guard(async () => {
                      const r = await syncWorkspaces();
                      toast.success(`Synced: ${r.pulled} downloaded, ${r.pushed} uploaded`);
                    })
                  }
                >
                  Sync
                </Button>
              )}
              <Button size="sm" variant="ghost" icon={<Upload className="h-3.5 w-3.5" />} onClick={() => fileInput.current?.click()}>
                Import
              </Button>
              <Button size="sm" variant="ghost" icon={<Download className="h-3.5 w-3.5" />} onClick={doExport} disabled={!workspaces.length}>
                Export
              </Button>
              <Button size="sm" variant="primary" icon={<FolderPlus className="h-3.5 w-3.5" />} onClick={() => setDialog({ kind: 'create' })}>
                New workspace
              </Button>
            </>
          }
        />
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void doImport(f);
            e.target.value = '';
          }}
        />
        {workspaces.length === 0 ? (
          <EmptyState
            icon={<FolderOpen className="h-5 w-5" />}
            title="No workspaces yet"
            body="Save the tabs of a window as a workspace — College, Development, Job Search — and reopen them any time."
            action={
              <Button variant="primary" size="sm" onClick={() => setDialog({ kind: 'create' })}>
                Create your first workspace
              </Button>
            }
          />
        ) : (
          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {workspaces.map((ws) => {
              const groups = new Set(ws.tabs.map((t) => t.groupName).filter(Boolean)).size;
              return (
                <div key={ws.id} className="flex flex-col rounded-lg border border-line bg-ink-850 p-3.5 transition-colors hover:border-line-strong">
                  <div className="flex items-start justify-between gap-2">
                    <button className="min-w-0 text-left" onClick={() => setDialog({ kind: 'view', ws })}>
                      <div className="truncate text-sm font-semibold">{ws.name}</div>
                      <div className="text-xs text-fg-subtle">
                        {ws.tabs.length} tab(s){groups ? ` · ${groups} group(s)` : ''} · updated {formatRelative(ws.updatedAt)}
                      </div>
                    </button>
                    <Dropdown
                      trigger={<Button variant="ghost" size="sm" className="!px-1.5" aria-label="Workspace actions" icon={<MoreHorizontal className="h-4 w-4" />} />}
                      items={[
                        { label: 'Rename', icon: <Pencil className="h-3.5 w-3.5" />, onSelect: () => (setName(ws.name), setDialog({ kind: 'rename', ws })) },
                        { label: 'Replace with current window', icon: <RefreshCw className="h-3.5 w-3.5" />, onSelect: () => void replaceWithCurrent(ws) },
                        { label: 'Share workspace', icon: <Send className="h-3.5 w-3.5" />, onSelect: () => navigate(`share?workspace=${ws.id}`) },
                        { label: 'Delete', icon: <Trash2 className="h-3.5 w-3.5" />, danger: true, onSelect: () => setDialog({ kind: 'delete', ws }) },
                      ]}
                    />
                  </div>
                  <div className="mt-3 flex -space-x-1">
                    {ws.tabs.slice(0, 8).map((t) => (
                      <span key={t.position} className="rounded-full border border-ink-850 bg-ink-800 p-1">
                        <Favicon url={t.faviconUrl} size={12} />
                      </span>
                    ))}
                    {ws.tabs.length > 8 && <span className="pl-2 text-2xs text-fg-subtle">+{ws.tabs.length - 8}</span>}
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    {ws.remoteId ? (
                      <Badge tone="blue">
                        <Cloud className="h-3 w-3" /> Synced
                      </Badge>
                    ) : (
                      <Badge>Local</Badge>
                    )}
                    <Button size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => setDialog({ kind: 'restore', ws })}>
                      Restore
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Notice>
        Restoring reopens the saved URLs in order, with pinned tabs and tab groups. It does not restore sign-ins, unsaved form input or scroll
        position.
      </Notice>

      <Dialog
        open={dialog?.kind === 'create'}
        onClose={close}
        title="New workspace"
        footer={
          <>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button variant="primary" onClick={create} loading={busy} disabled={!name.trim()}>
              Save tabs
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input placeholder="Workspace name, e.g. Development" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} aria-label="Workspace name" />
          <div className="flex gap-2 text-xs">
            {(['window', 'all'] as const).map((s) => (
              <Button key={s} size="sm" variant={scope === s ? 'primary' : 'secondary'} onClick={() => setScope(s)}>
                {s === 'window' ? 'Current window' : 'All windows'}
              </Button>
            ))}
          </div>
          <p className="text-xs">Tip: to save specific tabs, select them in the Tab Manager and choose “Save workspace”.</p>
        </div>
      </Dialog>

      <Dialog
        open={dialog?.kind === 'rename'}
        onClose={close}
        title="Rename workspace"
        footer={
          <>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button variant="primary" loading={busy} disabled={!name.trim()} onClick={() => dialog?.kind === 'rename' && rename(dialog.ws)}>
              Rename
            </Button>
          </>
        }
      >
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} aria-label="Workspace name" />
      </Dialog>

      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        danger
        title="Delete workspace?"
        body={dialog?.kind === 'delete' ? `“${dialog.ws.name}” and its ${dialog.ws.tabs.length} saved URL(s) will be deleted${dialog.ws.remoteId ? ', including the cloud copy' : ''}.` : ''}
        confirmLabel="Delete"
        loading={busy}
        onCancel={close}
        onConfirm={() => dialog?.kind === 'delete' && remove(dialog.ws)}
      />

      <Dialog
        open={dialog?.kind === 'restore'}
        onClose={close}
        title={dialog?.kind === 'restore' ? `Restore “${dialog.ws.name}”` : 'Restore'}
        footer={
          dialog?.kind === 'restore' && (
            <>
              <Button variant="ghost" onClick={() => restore(dialog.ws, false)} loading={busy}>
                Open here
              </Button>
              <Button variant="primary" onClick={() => restore(dialog.ws, true)} loading={busy}>
                Open in new window
              </Button>
            </>
          )
        }
      >
        {dialog?.kind === 'restore' && <p>{dialog.ws.tabs.filter((t) => isSafeUrl(t.url)).length} tab(s) will open.</p>}
      </Dialog>

      <Dialog open={dialog?.kind === 'view'} onClose={close} title={dialog?.kind === 'view' ? dialog.ws.name : ''} wide>
        {dialog?.kind === 'view' && (
          <ul className="divide-y divide-line">
            {dialog.ws.tabs.map((t) => (
              <li key={t.position} className="flex items-center gap-3 py-2">
                <Favicon url={t.faviconUrl} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-fg">{t.title || t.url}</div>
                  <div className="truncate text-xs text-fg-subtle">{t.url}</div>
                </div>
                {t.groupName && <Badge tone="blue">{t.groupName}</Badge>}
                {t.pinned && <Badge>Pinned</Badge>}
              </li>
            ))}
          </ul>
        )}
      </Dialog>
    </div>
  );
}
