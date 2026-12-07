import { Gamepad2, LayoutDashboard, PanelRight, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { useState } from 'react';
import { Brand, Meter, ModeBadge } from '../components/common';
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

  if (error) return <div className="w-[340px] p-4"><ErrorState message={error} onRetry={refresh} /></div>;
  if (!data) return <div className="w-[340px]"><Spinner /></div>;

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
    <div className="w-[340px] bg-ink-950">
      <header className="flex items-center justify-between border-b border-line px-4 py-3">
        <Brand compact />
        <ModeBadge mode={effectiveMode} />
      </header>

      <div className="space-y-3 p-4">
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: 'Active', value: counts.active, icon: Zap, tone: 'text-ok' },
            { label: 'Managed', value: counts.managed, icon: Sparkles, tone: 'text-accent-blue' },
            { label: 'Protected', value: counts.protected, icon: ShieldCheck, tone: 'text-accent' },
          ].map(({ label, value, icon: Icon, tone }) => (
            <div key={label} className="rounded-lg border border-line bg-ink-900 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-2xs text-fg-subtle">
                <Icon className={`h-3 w-3 ${tone}`} />
                {label}
              </div>
              <div className="num mt-1 text-lg font-semibold">{value}</div>
            </div>
          ))}
        </div>
        <p className="text-2xs text-fg-subtle">{counts.total} open tabs · {counts.paused} with paused activity</p>

        <div className="rounded-lg border border-line bg-ink-900 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-fg-muted">System memory</span>
            <span className="num font-medium">{memory ? `${memory.utilization}%` : 'Not measured yet'}</span>
          </div>
          {memory && (
            <>
              <div className="mt-2">
                <Meter value={memory.utilization} warnAt={settings.memoryThresholds.aggressive} dangerAt={settings.memoryThresholds.emergency} />
              </div>
              <div className="num mt-1.5 text-2xs text-fg-subtle">
                {formatBytes(memory.capacity - memory.available)} used of {formatBytes(memory.capacity)} · measured
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-between rounded-lg border border-line bg-ink-900 px-3 py-2.5">
          <div className="flex items-center gap-2 text-sm">
            <Gamepad2 className="h-4 w-4 text-accent" />
            <div>
              <div className="font-medium">Gaming Mode</div>
              <div className="text-2xs text-fg-subtle">Manage idle tabs now, sample less often</div>
            </div>
          </div>
          <Toggle label="Gaming Mode" checked={settings.gamingMode} onChange={toggleGaming} />
        </div>

        <Button variant="primary" className="w-full" onClick={optimize} loading={busy} icon={<Sparkles className="h-4 w-4" />}>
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
          <p className="text-2xs leading-relaxed text-fg-subtle">
            Website access not granted: idle tabs rely on Chrome's native throttling only.{' '}
            <button className="text-accent hover:underline" onClick={() => openDashboard('settings')}>
              Enable media pausing
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
