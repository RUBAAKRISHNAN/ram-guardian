import { Gamepad2, LayoutDashboard, PanelRight, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { useState } from 'react';
import { Brand, ModeBadge, RingGauge } from '../components/common';
import { useToast } from '../components/Toast';
import { Button, ErrorState, Spinner, Toggle } from '../components/ui';
import { useSnapshot } from '../hooks/useSnapshot';
import { openDashboard, send } from '../services/messaging';
import type { ManageResult } from '../types';
import { formatBytes } from '../utils/format';
import { summarizeResults } from '../utils/results';

export function Popup() {
  const { data, error, refresh } = useSnapshot();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  if (error) return <div className="w-[360px] p-4"><ErrorState message={error} onRetry={refresh} /></div>;
  if (!data) return <div className="w-[360px]"><Spinner /></div>;

  const { counts, memory, settings, effectiveMode } = data;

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

  const toggleGaming = async (enabled: boolean) => {
    try {
      const results = await send<ManageResult[]>({ type: 'setGamingMode', enabled });
      toast.success(enabled ? `Gaming Mode on. ${summarizeResults(results)}` : 'Gaming Mode off. Tabs resume when you return to them.');
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not change Gaming Mode');
    }
  };

  const openSidePanel = async () => {
    const win = await chrome.windows.getCurrent();
    if (win.id !== undefined) await chrome.sidePanel.open({ windowId: win.id });
    window.close();
  };

  return (
    <div className="w-[360px]">
      <header className="flex items-center justify-between border-b border-line bg-gradient-to-r from-accent/[0.08] via-transparent to-accent-violet/[0.08] px-4 py-3">
        <Brand compact />
        <ModeBadge mode={effectiveMode} />
      </header>

      <div className="space-y-3 p-4">
        <section className="surface flex items-center gap-4 rounded-2xl p-4">
          {memory ? (
            <RingGauge
              value={memory.utilization}
              warnAt={settings.memoryThresholds.aggressive}
              dangerAt={settings.memoryThresholds.emergency}
              size={92}
              stroke={9}
            />
          ) : (
            <div className="flex h-[92px] w-[92px] shrink-0 items-center justify-center rounded-full border border-dashed border-line-strong text-center text-2xs text-fg-subtle">
              Measuring…
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="label">System memory</div>
            {memory ? (
              <>
                <div className="num mt-1 text-lg font-semibold tracking-tight">
                  {formatBytes(memory.capacity - memory.available)}
                  <span className="text-sm font-normal text-fg-muted"> / {formatBytes(memory.capacity)}</span>
                </div>
                <div className="num mt-0.5 text-2xs text-fg-subtle">{formatBytes(memory.available)} available · measured</div>
              </>
            ) : (
              <div className="mt-1 text-sm text-fg-muted">Not measured yet</div>
            )}
            <div className="mt-2 text-2xs text-fg-subtle">
              {counts.total} open tabs · {counts.paused} with paused activity
            </div>
          </div>
        </section>

        <div className="grid grid-cols-3 gap-2">
          {[
            { label: 'Active', value: counts.active, icon: Zap, tone: 'text-ok bg-ok/10 border-ok/20' },
            { label: 'Managed', value: counts.managed, icon: Sparkles, tone: 'text-accent-blue bg-accent-blue/10 border-accent-blue/20' },
            { label: 'Protected', value: counts.protected, icon: ShieldCheck, tone: 'text-accent bg-accent/10 border-accent/20' },
          ].map(({ label, value, icon: Icon, tone }) => (
            <div key={label} className="surface rounded-xl px-3 py-2.5">
              <span className={`flex h-6 w-6 items-center justify-center rounded-md border ${tone}`}>
                <Icon className="h-3.5 w-3.5" />
              </span>
              <div className="num mt-2 text-xl font-semibold leading-none">{value}</div>
              <div className="mt-1 text-2xs text-fg-subtle">{label}</div>
            </div>
          ))}
        </div>

        <div className="surface flex items-center justify-between gap-3 rounded-xl px-3 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent-violet/25 bg-accent-violet/10 text-accent-violet">
              <Gamepad2 className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-medium">Gaming Mode</div>
              <div className="text-2xs text-fg-subtle">Manage idle tabs now, sample less often</div>
            </div>
          </div>
          <Toggle label="Gaming Mode" checked={settings.gamingMode} onChange={toggleGaming} />
        </div>

        <Button variant="primary" className="h-10 w-full" onClick={optimize} loading={busy} icon={<Sparkles className="h-4 w-4" />}>
          Optimize Now
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={() => openDashboard()} icon={<LayoutDashboard className="h-4 w-4" />}>
            Full Dashboard
          </Button>
          <Button onClick={openSidePanel} icon={<PanelRight className="h-4 w-4" />}>
            Side Panel
          </Button>
        </div>
        {!data.hostAccess && (
          <p className="rounded-xl border border-line bg-white/[0.02] px-3 py-2 text-2xs leading-relaxed text-fg-subtle">
            Website access not granted: idle tabs rely on Chrome's native throttling only.{' '}
            <button className="font-medium text-accent hover:underline" onClick={() => openDashboard('settings')}>
              Enable media pausing
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
