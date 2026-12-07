import { ChevronRight, Gauge, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { MemoryChart } from '../analytics/charts';
import { downsample } from '../analytics/aggregate';
import { ModeBadge, RingGauge } from '../components/common';
import { useToast } from '../components/Toast';
import { Button, Card, CardHeader, EmptyState, ErrorState, Notice, Spinner, Toggle } from '../components/ui';
import { navigate } from '../hooks/useRoute';
import { useSnapshot } from '../hooks/useSnapshot';
import { useStorageValue } from '../hooks/useStorage';
import { send } from '../services/messaging';
import type { EngineEvent, ManageResult, MemorySample } from '../types';
import { formatBytes, formatRelative } from '../utils/format';
import { summarizeResults } from '../utils/results';

/** Per-tab bookkeeping that is not useful at a glance; still listed in Analytics history. */
const QUIET_EVENTS = new Set<EngineEvent['type']>(['tab_auto_managed', 'tab_unsupported']);

export function Overview() {
  const { data, error, refresh } = useSnapshot();
  const memory = useStorageValue<MemorySample[]>('memory', []);
  const events = useStorageValue<EngineEvent[]>('events', []);
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  if (error) return <ErrorState message={error} onRetry={refresh} />;
  if (!data || !memory || !events) return <Spinner />;

  const { counts, settings, effectiveMode } = data;
  const m = data.memory;
  const pressure = m && m.utilization >= settings.memoryThresholds.emergency;

  const optimize = async () => {
    setBusy(true);
    try {
      toast.success(summarizeResults(await send<ManageResult[]>({ type: 'optimizeNow' })));
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Optimization failed');
    } finally {
      setBusy(false);
    }
  };

  const setUnload = async (on: boolean) => {
    await send({ type: 'updateSettings', patch: { autoUnload: on } });
    await refresh();
    toast.success(on ? 'Idle tabs will be unloaded. Click Optimize Now to free memory right away.' : 'Idle tabs will no longer be unloaded.');
  };

  const tiles = [
    { label: 'Open tabs', value: counts.total, hint: 'In all windows', route: 'tabs' },
    { label: 'Viewing now', value: counts.active, hint: 'The tab on screen in each window', route: 'tabs?state=ACTIVE' },
    { label: 'Unloaded', value: counts.unloaded, hint: 'Memory freed, reload on click', route: 'tabs?state=UNLOADED', tone: 'text-ok' },
    { label: 'Protected', value: counts.protected, hint: 'Kept awake, pinned or playing audio', route: 'tabs?state=PROTECTED' },
  ];

  return (
    <div className="space-y-6">
      {pressure && !settings.autoUnload && (
        <Notice tone="warn" icon={<Gauge className="h-4 w-4" />}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>Memory is at {m!.utilization}%. Turn on unloading to free memory from idle tabs.</span>
            <Button size="sm" variant="primary" onClick={() => setUnload(true)}>
              Turn on Unload idle tabs
            </Button>
          </div>
        </Notice>
      )}

      <Card>
        <div className="flex flex-col gap-8 p-6 md:flex-row md:items-center">
          {m ? (
            <RingGauge value={m.utilization} warnAt={settings.memoryThresholds.aggressive} dangerAt={settings.memoryThresholds.emergency} caption="used" />
          ) : (
            <div className="flex h-[132px] w-[132px] shrink-0 items-center justify-center rounded-full border border-dashed border-line-strong text-xs text-fg-subtle">
              Measuring…
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="text-sm text-fg-subtle">Memory in use</div>
            <div className="num mt-1 text-3xl font-semibold text-fg">
              {m ? formatBytes(m.capacity - m.available) : '—'}
              {m && <span className="text-lg font-normal text-fg-subtle"> / {formatBytes(m.capacity)}</span>}
            </div>
            <div className="mt-2 flex items-center gap-2 text-sm text-fg-subtle">
              {m && <span className="num">{formatBytes(m.available)} free</span>}
              <span>·</span>
              <ModeBadge mode={effectiveMode} />
            </div>
          </div>
          <div className="w-full space-y-3 md:w-72">
            <Button variant="primary" className="h-11 w-full" onClick={optimize} loading={busy} icon={<Sparkles className="h-4 w-4" />}>
              Optimize Now
            </Button>
            <div className="flex items-center justify-between rounded-lg border border-line px-3.5 py-2.5">
              <span className="text-sm text-fg">Unload idle tabs</span>
              <Toggle label="Unload idle tabs" checked={settings.autoUnload} onChange={setUnload} />
            </div>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {tiles.map((t) => (
          <button
            key={t.label}
            onClick={() => navigate(t.route)}
            className="surface group rounded-xl p-5 text-left transition-colors hover:border-line-strong hover:bg-ink-850"
            aria-label={`${t.label}: ${t.value}. Show these tabs`}
          >
            <div className="flex items-center justify-between text-sm text-fg-subtle">
              {t.label}
              <ChevronRight className="h-4 w-4 opacity-0 transition-opacity group-hover:opacity-100" />
            </div>
            <div className={`num mt-2 text-3xl font-semibold ${t.tone ?? 'text-fg'}`}>{t.value}</div>
            <div className="mt-1 truncate text-xs text-fg-subtle">{t.hint}</div>
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Memory history" />
          <div className="p-4">
            {memory.length < 2 ? <EmptyState title="Collecting samples…" /> : <MemoryChart samples={downsample(memory.slice(-180), 120)} height={200} />}
          </div>
        </Card>

        <Card>
          <CardHeader title="Recent activity" />
          {events.every((e) => QUIET_EVENTS.has(e.type)) ? (
            <EmptyState title="Nothing yet" />
          ) : (
            <ul className="divide-y divide-line">
              {[...events]
                .filter((e) => !QUIET_EVENTS.has(e.type))
                .reverse()
                .slice(0, 6)
                .map((e) => (
                  <li key={e.id} className="px-5 py-3">
                    <div className="truncate text-sm text-fg-muted">{e.message}</div>
                    <div className="num mt-0.5 text-xs text-fg-subtle">{formatRelative(e.t)}</div>
                  </li>
                ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
