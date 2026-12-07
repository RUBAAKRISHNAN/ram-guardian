import type { TransferSummary } from '@ram-guardian/shared';
import { Activity, ArrowLeftRight, Cpu, FolderOpen, Gauge, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MemoryChart } from '../analytics/charts';
import { downsample } from '../analytics/aggregate';
import { ModeBadge, RingGauge } from '../components/common';
import { useToast } from '../components/Toast';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Notice, Spinner, Stat } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { navigate } from '../hooks/useRoute';
import { useSnapshot } from '../hooks/useSnapshot';
import { useStorageValue } from '../hooks/useStorage';
import { MODE_DESCRIPTIONS } from '../background/policy';
import { api } from '../services/api';
import { send } from '../services/messaging';
import type { EngineEvent, LocalWorkspace, ManageResult, MemorySample } from '../types';
import { formatBytes, formatRelative } from '../utils/format';
import { summarizeResults } from '../utils/results';

export function Overview() {
  const { data, error, refresh } = useSnapshot();
  const memory = useStorageValue<MemorySample[]>('memory', []);
  const events = useStorageValue<EngineEvent[]>('events', []);
  const workspaces = useStorageValue<LocalWorkspace[]>('workspaces', []);
  const { auth } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [transfers, setTransfers] = useState<TransferSummary[] | null>(null);

  useEffect(() => {
    if (!auth) return;
    api.listTransfers(1).then(
      (r) => setTransfers(r.items.slice(0, 4)),
      () => setTransfers([]),
    );
  }, [auth]);

  if (error) return <ErrorState message={error} onRetry={refresh} />;
  if (!data || !memory || !events || !workspaces) return <Spinner />;

  const { counts, settings, effectiveMode } = data;
  const m = data.memory;
  const pressure = m && m.utilization >= settings.memoryThresholds.emergency;

  const optimize = async () => {
    setBusy(true);
    try {
      toast.success(summarizeResults(await send<ManageResult[]>({ type: 'optimizeNow' })));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Optimization failed');
    } finally {
      setBusy(false);
    }
  };

  const idleUnprotected = data.tabs.filter((t) => !t.active && t.state !== 'PROTECTED' && t.state !== 'UNSUPPORTED' && !t.discarded);

  return (
    <div className="space-y-4">
      {pressure && (
        <Notice tone="warn" icon={<Gauge className="h-4 w-4" />}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              System memory is at {m!.utilization}%. Optional: unload idle tabs to free memory. They stay in the tab strip and reload when clicked.
            </span>
            <Button size="sm" variant="danger" onClick={() => navigate('tabs')}>
              Review {idleUnprotected.length} idle tab(s)
            </Button>
          </div>
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            icon={<Cpu className="h-4 w-4" />}
            title="Resource overview"
            subtitle="chrome.system.memory · sampled every minute"
            actions={<Badge tone="ok">Measured</Badge>}
          />
          <div className="flex flex-col items-center gap-6 p-5 sm:flex-row sm:items-center">
            {m ? (
              <RingGauge value={m.utilization} warnAt={settings.memoryThresholds.aggressive} dangerAt={settings.memoryThresholds.emergency} caption="in use" />
            ) : (
              <div className="flex h-[132px] w-[132px] shrink-0 items-center justify-center rounded-full border border-dashed border-line-strong text-xs text-fg-subtle">
                Not measured
              </div>
            )}
            <div className="grid w-full flex-1 grid-cols-2 gap-x-4 gap-y-5">
              <Stat label="Total RAM" value={m ? formatBytes(m.capacity) : '—'} />
              <Stat label="Available" value={m ? formatBytes(m.available) : '—'} tone="ok" />
              <Stat label="In use" value={m ? formatBytes(m.capacity - m.available) : '—'} hint={m ? `${m.utilization}% utilization` : undefined} />
              <Stat label="Last sample" value={m ? formatRelative(m.t) : '—'} />
            </div>
          </div>
          <div className="border-t border-line p-3">
            {memory.length < 2 ? (
              <EmptyState title="Collecting memory samples" body="The chart fills in as samples are taken." />
            ) : (
              <MemoryChart samples={downsample(memory.slice(-180), 120)} height={180} />
            )}
          </div>
          <p className="px-4 pb-3 text-2xs text-fg-subtle">Per-process browser data is not exposed to extensions in stable Chrome, so it is not shown.</p>
        </Card>

        <Card>
          <CardHeader icon={<Sparkles className="h-4 w-4" />} title="Optimization status" actions={<ModeBadge mode={effectiveMode} />} />
          <div className="space-y-4 p-4 text-xs text-fg-muted">
            <p className="leading-relaxed">{MODE_DESCRIPTIONS[effectiveMode]}</p>
            {effectiveMode !== settings.mode && (
              <p className="rounded-lg border border-warn/25 bg-warn/10 px-2.5 py-1.5 text-warn">Escalated from {settings.mode} by memory pressure.</p>
            )}
            <div className="grid grid-cols-2 gap-x-3 gap-y-4 rounded-xl border border-line bg-ink-950/40 p-3">
              <Stat label="Auto-manage" value={settings.autoManage ? 'On' : 'Off'} />
              <Stat label="Threshold" value={`${settings.inactivityMinutes}m`} />
              <Stat label="Gaming" value={settings.gamingMode ? 'On' : 'Off'} tone={settings.gamingMode ? 'accent' : 'default'} />
              <Stat label="Site access" value={data.hostAccess ? 'Granted' : 'Not granted'} tone={data.hostAccess ? 'ok' : 'warn'} />
            </div>
            <Button variant="primary" className="w-full" onClick={optimize} loading={busy} icon={<Sparkles className="h-4 w-4" />}>
              Optimize Now
            </Button>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader icon={<Activity className="h-4 w-4" />} title="Tab activity" actions={<Button size="sm" variant="ghost" onClick={() => navigate('tabs')}>Open</Button>} />
          <div className="grid grid-cols-2 gap-x-4 gap-y-5 p-4 sm:grid-cols-3">
            <Stat label="Open" value={counts.total} />
            <Stat label="Active" value={counts.active} tone="ok" />
            <Stat label="Paused" value={counts.paused} tone="warn" />
            <Stat label="Managed" value={counts.managed} tone="accent" />
            <Stat label="Protected" value={counts.protected} />
            <Stat label="Unsupported" value={counts.unsupported} />
          </div>
        </Card>

        <Card>
          <CardHeader icon={<FolderOpen className="h-4 w-4" />} title="Workspaces" actions={<Button size="sm" variant="ghost" onClick={() => navigate('workspaces')}>Manage</Button>} />
          {workspaces.length === 0 ? (
            <EmptyState title="No workspaces" body="Save a window as a workspace to reopen it later." />
          ) : (
            <ul className="divide-y divide-line">
              {workspaces.slice(0, 5).map((w) => (
                <li key={w.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs transition-colors hover:bg-white/[0.03]">
                  <span className="truncate font-medium text-fg">{w.name}</span>
                  <Badge>{w.tabs.length} tabs</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader icon={<ArrowLeftRight className="h-4 w-4" />} title="Sharing activity" actions={<Button size="sm" variant="ghost" onClick={() => navigate('share')}>Share</Button>} />
          {!auth ? (
            <EmptyState title="Not signed in" body="Sign in from the Share Center to send tabs to other profiles and devices." />
          ) : transfers === null ? (
            <Spinner />
          ) : transfers.length === 0 ? (
            <EmptyState title="No transfers yet" />
          ) : (
            <ul className="divide-y divide-line">
              {transfers.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                  <span className="text-fg">
                    {t.direction === 'sent' ? 'Sent' : 'Received'} {t.tabCount} tab(s)
                  </span>
                  <span className="text-fg-subtle">
                    {t.status} · {formatRelative(t.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader title="Recent events" subtitle="What the engine actually did" />
        {events.length === 0 ? (
          <EmptyState title="No events yet" body="Events appear when tabs are managed, paused or resumed." />
        ) : (
          <ul className="max-h-80 divide-y divide-line overflow-y-auto">
            {[...events].reverse().slice(0, 30).map((e) => (
              <li key={e.id} className="flex items-center gap-3 px-4 py-2.5 text-xs transition-colors hover:bg-white/[0.03]">
                <span className="num w-20 shrink-0 text-fg-subtle">{formatRelative(e.t)}</span>
                <Badge className="shrink-0">{e.type.replace(/_/g, ' ')}</Badge>
                <span className="min-w-0 flex-1 truncate text-fg-muted">{e.message}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
