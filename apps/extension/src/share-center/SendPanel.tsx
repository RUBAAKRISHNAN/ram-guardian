import { EXPIRATION_MINUTES, formatShareCode, isSafeUrl, type CreatedTransfer, type TabPayload } from '@ram-guardian/shared';
import { Ban, Check, Copy, Layers, Moon, QrCode, Send, Timer } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useMemo, useState } from 'react';
import { Favicon } from '../components/common';
import { useToast } from '../components/Toast';
import { Badge, Button, Card, CardHeader, Checkbox, ConfirmDialog, EmptyState, ErrorState, Notice, Select, Spinner } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useSnapshot } from '../hooks/useSnapshot';
import { useStorageValue } from '../hooks/useStorage';
import { api } from '../services/api';
import { send } from '../services/messaging';
import { collectTabs } from '../services/tabs';
import type { LocalWorkspace, ManageResult } from '../types';
import { formatRelative } from '../utils/format';
import { summarizeResults } from '../utils/results';

const EXPIRY_LABEL: Record<number, string> = { 5: '5 minutes', 15: '15 minutes', 60: '1 hour', 360: '6 hours', 1440: '24 hours' };
const STATUS_POLL_MS = 4_000;

export function SendPanel({ preselected, preselectedWorkspace }: { preselected: number[]; preselectedWorkspace: string }) {
  const { data, error, refresh } = useSnapshot();
  const { ensureDevice } = useAuth();
  const toast = useToast();
  const workspaces = useStorageValue<LocalWorkspace[]>('workspaces', []);
  const [selected, setSelected] = useState<Set<number>>(new Set(preselected));
  const [workspaceId, setWorkspaceId] = useState(preselectedWorkspace);
  const [expiry, setExpiry] = useState<number>(data?.settings.defaultShareExpiryMinutes ?? 15);
  const [pending, setPending] = useState<{ payload: TabPayload[]; skipped: number; sourceTabIds: number[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [transfer, setTransfer] = useState<(CreatedTransfer & { sourceTabIds: number[] }) | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [sleepOffer, setSleepOffer] = useState(false);

  useEffect(() => {
    if (data) setExpiry((e) => (EXPIRATION_MINUTES as readonly number[]).includes(e) ? e : data.settings.defaultShareExpiryMinutes);
  }, [data]);

  const shareable = useMemo(() => (data?.tabs ?? []).filter((t) => isSafeUrl(t.url)), [data]);
  const groups = useMemo(() => {
    const ids = [...new Set(shareable.map((t) => t.groupId).filter((g) => g >= 0))];
    return ids;
  }, [shareable]);
  const windows = useMemo(() => [...new Set(shareable.map((t) => t.windowId))], [shareable]);

  // Live status for the active transfer: claimed / revoked / expired.
  useEffect(() => {
    if (!transfer || transfer.status !== 'pending') return;
    const timer = setInterval(async () => {
      try {
        const { transfer: latest } = await api.getTransfer(transfer.id);
        if (latest.status !== transfer.status) {
          setTransfer((t) => (t ? { ...t, ...latest } : t));
          if (latest.status === 'claimed') {
            toast.success(`Tabs received${latest.receiverDeviceName ? ` on ${latest.receiverDeviceName}` : ''}`);
            if (data?.settings.offerShareAndSleep && transfer.sourceTabIds.length) setSleepOffer(true);
          }
        }
      } catch {
        // Transient network errors: try again on the next interval.
      }
    }, STATUS_POLL_MS);
    return () => clearInterval(timer);
  }, [transfer, data, toast]);

  useEffect(() => {
    if (!transfer) return setQr(null);
    chrome.storage.local.get('settings').then(({ settings }) => {
      const base = ((settings as { serverUrl?: string } | undefined)?.serverUrl ?? 'http://localhost:4000').replace(/\/+$/, '');
      // The code is in the fragment so it never reaches server logs when the QR is opened.
      return QRCode.toDataURL(`${base}/receive#code=${formatShareCode(transfer.code)}`, {
        margin: 1,
        width: 220,
        color: { dark: '#0a1224', light: '#e6edf9' },
      });
    }).then(setQr, () => setQr(null));
  }, [transfer]);

  if (error) return <ErrorState message={error} onRetry={refresh} />;
  if (!data) return <Spinner />;

  const prepare = async () => {
    try {
      if (workspaceId) {
        const ws = workspaces?.find((w) => w.id === workspaceId);
        if (!ws) throw new Error('Workspace not found');
        setPending({ payload: ws.tabs.map((t, i) => ({ ...t, position: i })), skipped: 0, sourceTabIds: [] });
      } else {
        const ids = [...selected];
        const { payload, skipped } = await collectTabs(ids);
        if (payload.length === 0) throw new Error('Select at least one web page to share');
        setPending({ payload, skipped, sourceTabIds: ids });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not prepare tabs');
    }
  };

  const create = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      const deviceId = await ensureDevice();
      const { transfer: created } = await api.createTransfer(deviceId, expiry, pending.payload);
      setTransfer({ ...created, sourceTabIds: pending.sourceTabIds });
      setPending(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create transfer');
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    if (!transfer) return;
    try {
      await api.revokeTransfer(transfer.id);
      setTransfer({ ...transfer, status: 'revoked' });
      toast.success('Transfer revoked. The code no longer works.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not revoke');
    }
  };

  const shareAndSleep = async () => {
    if (!transfer) return;
    setSleepOffer(false);
    try {
      const results = await send<ManageResult[]>({ type: 'pauseTabs', tabIds: transfer.sourceTabIds });
      toast.success(summarizeResults(results));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not manage the original tabs');
    }
  };

  const toggle = (id: number, on: boolean) =>
    setSelected((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });

  const selectWhere = (pred: (t: (typeof shareable)[number]) => boolean) => {
    setWorkspaceId('');
    setSelected(new Set(shareable.filter(pred).map((t) => t.id)));
  };

  if (transfer) {
    const expired = new Date(transfer.expiresAt).getTime() < Date.now();
    const status = transfer.status === 'pending' && expired ? 'expired' : transfer.status;
    return (
      <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
        <Card>
          <CardHeader icon={<Send className="h-4 w-4" />} title="Transfer ready" subtitle={`${transfer.tabCount} tab(s) · single use`} />
          <div className="space-y-4 p-4">
            <div>
              <div className="label mb-1.5">Sharing code</div>
              <div className="flex items-center gap-3">
                <code className="num rounded-lg border border-accent/30 bg-accent-soft px-4 py-2.5 font-mono text-2xl font-semibold tracking-[0.2em] text-accent">
                  {formatShareCode(transfer.code)}
                </code>
                <Button
                  size="sm"
                  icon={<Copy className="h-3.5 w-3.5" />}
                  onClick={async () => {
                    await navigator.clipboard.writeText(formatShareCode(transfer.code));
                    toast.success('Code copied');
                  }}
                >
                  Copy
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge tone={status === 'pending' ? 'accent' : status === 'claimed' ? 'ok' : 'default'}>{status}</Badge>
              <span className="flex items-center gap-1 text-fg-muted">
                <Timer className="h-3.5 w-3.5" />
                {status === 'pending' ? `Expires ${formatRelative(transfer.expiresAt)}` : `Expired or closed`}
              </span>
            </div>
            <Notice icon={<QrCode className="h-4 w-4" />}>
              On the receiving profile or device, open RAM Guardian → Share Center → Receive and enter this code (or scan the QR code). Only
              URLs and titles are shared — never cookies, sign-ins or page state.
            </Notice>
            <div className="flex gap-2">
              {status === 'pending' && (
                <Button variant="danger" size="sm" icon={<Ban className="h-3.5 w-3.5" />} onClick={revoke}>
                  Revoke
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => setTransfer(null)}>
                New transfer
              </Button>
            </div>
            {sleepOffer && (
              <div className="rounded-lg border border-line-strong bg-ink-850 p-3">
                <div className="flex items-start gap-2.5">
                  <Moon className="mt-0.5 h-4 w-4 text-accent" />
                  <div className="flex-1 text-xs text-fg-muted">
                    <div className="mb-1 text-sm font-medium text-fg">Share &amp; Sleep</div>
                    The tabs arrived. Pause background activity in the {transfer.sourceTabIds.length} original tab(s) here? They stay open; nothing is
                    closed or unloaded.
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" variant="primary" icon={<Check className="h-3.5 w-3.5" />} onClick={shareAndSleep}>
                        Pause originals
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setSleepOffer(false)}>
                        Keep running
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </Card>
        <Card className="flex items-center justify-center p-4">
          {qr && status === 'pending' ? (
            <img src={qr} width={220} height={220} alt="QR code containing the sharing code" className="rounded-lg" />
          ) : (
            <div className="flex h-[220px] w-[220px] items-center justify-center text-xs text-fg-subtle">QR code unavailable</div>
          )}
        </Card>
      </div>
    );
  }

  const count = workspaceId ? (workspaces?.find((w) => w.id === workspaceId)?.tabs.length ?? 0) : selected.size;

  return (
    <Card>
      <CardHeader
        icon={<Send className="h-4 w-4" />}
        title="Send tabs"
        subtitle="Choose tabs, a window, a tab group or a workspace"
        actions={
          <Button variant="primary" size="sm" disabled={count === 0} onClick={prepare} icon={<Send className="h-3.5 w-3.5" />}>
            Share {count || ''} tab{count === 1 ? '' : 's'}
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        {windows.map((w, i) => (
          <Button key={w} size="sm" onClick={() => selectWhere((t) => t.windowId === w)}>
            All in window {i + 1}
          </Button>
        ))}
        {groups.map((g, i) => (
          <Button key={g} size="sm" icon={<Layers className="h-3.5 w-3.5" />} onClick={() => selectWhere((t) => t.groupId === g)}>
            Tab group {i + 1}
          </Button>
        ))}
        <Select
          className="w-48"
          aria-label="Share a workspace"
          value={workspaceId}
          onChange={(e) => {
            setWorkspaceId(e.target.value);
            if (e.target.value) setSelected(new Set());
          }}
        >
          <option value="">Share a workspace…</option>
          {workspaces?.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name} ({w.tabs.length})
            </option>
          ))}
        </Select>
        <div className="ml-auto flex items-center gap-2 text-xs text-fg-muted">
          <Timer className="h-3.5 w-3.5" />
          <Select className="w-36" aria-label="Expiration" value={String(expiry)} onChange={(e) => setExpiry(Number(e.target.value))}>
            {EXPIRATION_MINUTES.map((m) => (
              <option key={m} value={m}>
                {EXPIRY_LABEL[m]}
              </option>
            ))}
          </Select>
        </div>
      </div>
      {workspaceId ? (
        <ul className="divide-y divide-line">
          {workspaces?.find((w) => w.id === workspaceId)?.tabs.map((t) => (
            <li key={t.position} className="flex items-center gap-3 px-4 py-2 text-sm">
              <Favicon url={t.faviconUrl} />
              <span className="truncate">{t.title || t.url}</span>
            </li>
          ))}
        </ul>
      ) : shareable.length === 0 ? (
        <EmptyState title="No shareable tabs" body="Only http(s) pages can be shared. Browser pages like chrome:// are skipped." />
      ) : (
        <ul className="max-h-[420px] divide-y divide-line overflow-y-auto">
          {shareable.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-4 py-2 hover:bg-ink-850">
              <Checkbox label={`Share ${t.title}`} checked={selected.has(t.id)} onChange={(on) => toggle(t.id, on)} />
              <Favicon url={t.favIconUrl} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm">{t.title}</div>
                <div className="truncate text-xs text-fg-subtle">{t.url}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={pending !== null}
        title={`Upload ${pending?.payload.length ?? 0} URL(s)?`}
        confirmLabel="Create sharing code"
        loading={busy}
        onCancel={() => setPending(null)}
        onConfirm={create}
        body={
          <div className="space-y-2">
            <p>
              These titles and URLs will be sent to your RAM Guardian server and kept until the transfer is claimed, revoked or expires (
              {EXPIRY_LABEL[expiry]}). Cookies and sign-ins are never shared.
            </p>
            {pending && pending.skipped > 0 && <p className="text-warn">{pending.skipped} browser page(s) cannot be shared and were skipped.</p>}
            <ul className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-line bg-ink-900 p-2 text-xs">
              {pending?.payload.map((t) => (
                <li key={t.position} className="truncate">
                  {t.url}
                </li>
              ))}
            </ul>
          </div>
        }
      />
    </Card>
  );
}
