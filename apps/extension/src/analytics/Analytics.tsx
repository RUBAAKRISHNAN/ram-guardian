import type { AnalyticsSummary } from '@ram-guardian/shared';
import { Activity, ArrowLeftRight, BarChart3, Cpu, FlaskConical } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Badge, Card, CardHeader, EmptyState, Spinner, Stat } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useSnapshot } from '../hooks/useSnapshot';
import { useStorageValue } from '../hooks/useStorage';
import { api } from '../services/api';
import type { DailyCounters, EngineEvent, MemorySample } from '../types';
import { dayKey } from '../background/storage';
import { formatRelative } from '../utils/format';
import { dailySeries, downsample, estimateImpact, totals, weeklySeries } from './aggregate';
import { ActivityBars, MemoryChart } from './charts';

export function Analytics() {
  const { data: snap } = useSnapshot();
  const memory = useStorageValue<MemorySample[]>('memory', []);
  const daily = useStorageValue<Record<string, DailyCounters>>('daily', {});
  const events = useStorageValue<EngineEvent[]>('events', []);
  const { auth } = useAuth();
  const [cloud, setCloud] = useState<AnalyticsSummary | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);

  useEffect(() => {
    if (!auth) return;
    api.analytics().then(
      (r) => setCloud(r.summary),
      (e: unknown) => setCloudError(e instanceof Error ? e.message : 'Unavailable'),
    );
  }, [auth]);

  const today = dayKey(Date.now());
  const days = useMemo(() => (daily ? dailySeries(daily, today, 14) : []), [daily, today]);
  const weeks = useMemo(() => (daily ? weeklySeries(daily, today, 6) : []), [daily, today]);
  const all = useMemo(() => (daily ? totals(daily) : {}), [daily]);
  const impact = useMemo(() => (events && memory ? estimateImpact(events, memory).slice(-6).reverse() : []), [events, memory]);

  if (!memory || !daily || !events || !snap) return <Spinner label="Loading analytics" />;

  const pausedTotal = (all.tab_paused ?? 0) + (all.manual_pause ?? 0);
  const resumedTotal = (all.tab_resumed ?? 0) + (all.manual_resume ?? 0);
  const memoryAvgDays = days.filter((d) => d.memoryAvg !== null).map((d) => ({ label: d.label, avg: d.memoryAvg, max: d.memoryMax }));

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader icon={<Activity className="h-4 w-4" />} title="Right now" subtitle="Live state from the background engine" actions={<Badge tone="ok">Measured</Badge>} />
        <div className="grid grid-cols-2 gap-4 p-4 md:grid-cols-5">
          <Stat label="Open tabs" value={snap.counts.total} />
          <Stat label="Active" value={snap.counts.active} tone="ok" />
          <Stat label="Managed" value={snap.counts.managed} tone="accent" hint={`${snap.counts.paused} with paused activity`} />
          <Stat label="Protected" value={snap.counts.protected} />
          <Stat label="Memory" value={snap.memory ? `${snap.memory.utilization}%` : '—'} tone={snap.memory && snap.memory.utilization >= 90 ? 'danger' : 'default'} />
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader icon={<Cpu className="h-4 w-4" />} title="System memory — last 24 hours" subtitle={`${memory.length} samples from chrome.system.memory`} actions={<Badge tone="ok">Measured</Badge>} />
          <div className="p-3">
            {memory.length < 2 ? <EmptyState title="Collecting samples" body="A sample is taken every minute." /> : <MemoryChart samples={downsample(memory, 240)} />}
          </div>
        </Card>
        <Card>
          <CardHeader icon={<Cpu className="h-4 w-4" />} title="Daily memory utilization" subtitle="Average and peak per day" actions={<Badge tone="ok">Measured</Badge>} />
          <div className="p-4">
            {memoryAvgDays.length === 0 ? (
              <EmptyState title="No daily data yet" />
            ) : (
              <ul className="space-y-2">
                {memoryAvgDays.slice(-7).map((d) => (
                  <li key={d.label} className="flex items-center gap-3 text-xs">
                    <span className="num w-10 text-fg-subtle">{d.label}</span>
                    <div className="relative h-2 flex-1 rounded-full bg-ink-700">
                      <div className="absolute h-2 rounded-full bg-accent/40" style={{ width: `${d.max ?? 0}%` }} />
                      <div className="absolute h-2 rounded-full bg-accent" style={{ width: `${d.avg ?? 0}%` }} />
                    </div>
                    <span className="num w-24 text-right text-fg-muted">
                      avg {d.avg}% · max {d.max ?? '—'}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader icon={<BarChart3 className="h-4 w-4" />} title="Daily activity" subtitle="Last 14 days" />
          <div className="p-3">
            <ActivityBars data={days} xKey="label" />
          </div>
        </Card>
        <Card>
          <CardHeader icon={<BarChart3 className="h-4 w-4" />} title="Weekly activity" subtitle="Last 6 weeks" />
          <div className="p-3">
            <ActivityBars data={weeks} xKey="label" />
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Optimization totals" subtitle="Last 90 days, this profile" />
          <div className="grid grid-cols-2 gap-4 p-4">
            <Stat label="Paused" value={pausedTotal} tone="warn" />
            <Stat label="Resumed" value={resumedTotal} tone="ok" />
            <Stat label="Auto-managed" value={all.tab_auto_managed ?? 0} />
            <Stat label="Optimize Now" value={all.optimize_now ?? 0} />
            <Stat label="Gaming Mode" value={all.gaming_mode_on ?? 0} />
            <Stat label="Unsupported" value={all.tab_unsupported ?? 0} />
          </div>
        </Card>
        <Card>
          <CardHeader icon={<ArrowLeftRight className="h-4 w-4" />} title="Transfers" subtitle={auth ? 'From your account' : 'Sign in to see transfer statistics'} />
          <div className="grid grid-cols-2 gap-4 p-4">
            {cloud ? (
              <>
                <Stat label="Sent" value={cloud.transfers.sent} />
                <Stat label="Received" value={cloud.transfers.received} />
                <Stat label="Pending" value={cloud.transfers.pending} tone="accent" />
                <Stat label="Expired / revoked" value={cloud.transfers.expired + cloud.transfers.revoked} />
              </>
            ) : (
              <p className="col-span-2 text-xs text-fg-subtle">{cloudError ?? (auth ? 'Loading…' : 'Not signed in.')}</p>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader icon={<FlaskConical className="h-4 w-4" />} title="Estimated impact" subtitle="System memory 5 min before vs after" actions={<Badge tone="warn">Estimate</Badge>} />
          <div className="p-4">
            {impact.length === 0 ? (
              <p className="text-xs text-fg-subtle">Run Optimize Now or Gaming Mode to see before/after measurements.</p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {impact.map((i) => (
                  <li key={i.t} className="flex justify-between">
                    <span className="text-fg-muted">
                      {i.eventType.replace(/_/g, ' ')} · {formatRelative(i.t)}
                    </span>
                    <span className={i.delta < 0 ? 'num text-ok' : 'num text-fg-subtle'}>
                      {i.before}% → {i.after}% ({i.delta > 0 ? '+' : ''}
                      {i.delta})
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-2xs leading-relaxed text-fg-subtle">
              System-wide and correlational: other apps also change memory use. RAM Guardian never estimates per-tab memory.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
