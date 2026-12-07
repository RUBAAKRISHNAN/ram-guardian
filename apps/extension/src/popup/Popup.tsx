import { Gamepad2, LayoutDashboard, MemoryStick, PanelRight } from 'lucide-react';
import { useState } from 'react';
import { Brand, ModeBadge, RingGauge } from '../components/common';
import { useToast } from '../components/Toast';
import { Button, ErrorState, Spinner, Toggle } from '../components/ui';
import { useSnapshot } from '../hooks/useSnapshot';
import { Welcome, useWelcomeDone } from '../components/Welcome';
import { openDashboard, send } from '../services/messaging';
import type { ManageResult } from '../types';
import { formatBytes } from '../utils/format';
import { summarizeResults } from '../utils/results';

export function Popup() {
  const { data, error, refresh } = useSnapshot();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const welcomeDone = useWelcomeDone();

  if (welcomeDone === false) return <div className="w-[340px]"><Welcome compact /></div>;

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

  const toggleUnload = async (enabled: boolean) => {
    try {
      await send({ type: 'updateSettings', patch: { autoUnload: enabled } });
      toast.success(enabled ? `Idle tabs will be unloaded after ${settings.unloadAfterMinutes} min. Optimize Now unloads them right away.` : 'Idle tabs will no longer be unloaded.');
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not change the setting');
    }
  };

  const openSidePanel = async () => {
    const win = await chrome.windows.getCurrent();
    if (win.id !== undefined) await chrome.sidePanel.open({ windowId: win.id });
    window.close();
  };

  return (
    <div className="w-[340px]">
      <header className="flex items-center justify-between border-b border-line px-4 py-3">
        <Brand compact />
        <ModeBadge mode={effectiveMode} />
      </header>

      <div className="space-y-3 p-4">
        <section className="flex items-center gap-4">
          {memory ? (
            <RingGauge
              value={memory.utilization}
              warnAt={settings.memoryThresholds.aggressive}
              dangerAt={settings.memoryThresholds.emergency}
              size={76}
              stroke={7}
            />
          ) : (
            <div className="flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-full border border-dashed border-line-strong text-2xs text-fg-subtle">
              —
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="text-xs text-fg-subtle">Memory in use</div>
            {memory ? (
              <div className="num mt-0.5 text-base font-semibold">
                {formatBytes(memory.capacity - memory.available)}
                <span className="text-sm font-normal text-fg-subtle"> / {formatBytes(memory.capacity)}</span>
              </div>
            ) : (
              <div className="mt-0.5 text-sm text-fg-muted">Measuring…</div>
            )}
            <div className="num mt-1 text-xs text-fg-subtle">{memory ? `${formatBytes(memory.available)} free` : ''}</div>
          </div>
        </section>

        <div className="grid grid-cols-3 divide-x divide-line rounded-lg border border-line">
          {[
            { label: 'Open', value: counts.total, route: 'tabs' },
            { label: 'Unloaded', value: counts.unloaded, route: 'tabs?state=UNLOADED' },
            { label: 'Protected', value: counts.protected, route: 'tabs?state=PROTECTED' },
          ].map(({ label, value, route }) => (
            <button key={label} className="px-3 py-2 text-left transition-colors hover:bg-white/[0.04]" onClick={() => openDashboard(route)} aria-label={`${label}: ${value}. Show these tabs`}>
              <div className="num text-base font-semibold">{value}</div>
              <div className="text-2xs text-fg-subtle">{label}</div>
            </button>
          ))}
        </div>

        <div className="divide-y divide-line rounded-lg border border-line">
          <div className="flex items-center justify-between px-3 py-2.5">
            <span className="flex items-center gap-2 text-sm">
              <MemoryStick className="h-4 w-4 text-fg-subtle" />
              Unload idle tabs
            </span>
            <Toggle label="Unload idle tabs" checked={settings.autoUnload} onChange={toggleUnload} />
          </div>
          <div className="flex items-center justify-between px-3 py-2.5">
            <span className="flex items-center gap-2 text-sm">
              <Gamepad2 className="h-4 w-4 text-fg-subtle" />
              Gaming Mode
            </span>
            <Toggle label="Gaming Mode" checked={settings.gamingMode} onChange={toggleGaming} />
          </div>
        </div>

        <Button variant="primary" className="w-full" onClick={optimize} loading={busy}>
          Optimize Now
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" className="h-8" onClick={() => openDashboard()} icon={<LayoutDashboard className="h-3.5 w-3.5" />}>
            Dashboard
          </Button>
          <Button size="sm" className="h-8" onClick={openSidePanel} icon={<PanelRight className="h-3.5 w-3.5" />}>
            Side Panel
          </Button>
        </div>
        {!data.hostAccess && (
          <button className="w-full text-center text-2xs text-fg-subtle hover:text-fg" onClick={() => openDashboard('settings')}>
            Media pausing is off · <span className="text-accent">Turn on</span>
          </button>
        )}
      </div>
    </div>
  );
}
