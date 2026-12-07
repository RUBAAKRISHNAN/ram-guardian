import { BarChart3, FolderOpen, Gamepad2, LayoutDashboard, ListTree, Settings as SettingsIcon, Share2 } from 'lucide-react';
import { Analytics } from '../analytics/Analytics';
import { Brand, Meter, ModeBadge } from '../components/common';
import { cx } from '../components/ui';
import { useRoute } from '../hooks/useRoute';
import { useSnapshot } from '../hooks/useSnapshot';
import { Settings } from '../settings/Settings';
import { ShareCenter } from '../share-center/ShareCenter';
import { TabManager } from '../tab-manager/TabManager';
import { WorkspaceManager } from '../workspaces/WorkspaceManager';
import { Overview } from './Overview';
import { Welcome, useWelcomeDone } from '../components/Welcome';

const NAV = [
  { path: '', label: 'Dashboard', icon: LayoutDashboard, title: 'Dashboard', render: () => <Overview /> },
  { path: 'tabs', label: 'Tab Manager', icon: ListTree, title: 'Tab Manager', render: () => <TabManager /> },
  { path: 'share', label: 'Share Center', icon: Share2, title: 'Share Center', render: () => <ShareCenter /> },
  { path: 'workspaces', label: 'Workspaces', icon: FolderOpen, title: 'Workspaces', render: () => <WorkspaceManager /> },
  { path: 'analytics', label: 'Analytics', icon: BarChart3, title: 'Analytics', render: () => <Analytics /> },
  { path: 'settings', label: 'Settings', icon: SettingsIcon, title: 'Settings', render: () => <Settings /> },
];

export function App() {
  const { path } = useRoute();
  const { data } = useSnapshot();
  const current = NAV.find((n) => n.path === path) ?? NAV[0]!;
  const memory = data?.memory;
  const thresholds = data?.settings.memoryThresholds;
  const welcomeDone = useWelcomeDone();
  if (welcomeDone === undefined) return null;
  if (!welcomeDone) return <Welcome />;

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-ink-950 px-3 py-4 lg:flex">
        <div className="px-2 pb-5">
          <Brand />
        </div>
        <nav className="space-y-0.5">
          {NAV.map((n) => {
            const Icon = n.icon;
            const active = n === current;
            return (
              <a
                key={n.path}
                href={`#/${n.path}`}
                aria-current={active ? 'page' : undefined}
                className={cx(
                  'group flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors',
                  active
                    ? 'bg-white/[0.07] font-medium text-fg'
                    : 'text-fg-muted hover:bg-white/[0.04] hover:text-fg',
                )}
              >
                <Icon className={cx('h-4 w-4 transition-colors', active ? 'text-fg' : 'text-fg-subtle group-hover:text-fg-muted')} />
                {n.label}
              </a>
            );
          })}
        </nav>

        <div className="mt-auto space-y-3 border-t border-line px-2.5 pt-4 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-fg-subtle">Memory</span>
            <span className="num font-semibold text-fg">{memory ? `${memory.utilization}%` : '—'}</span>
          </div>
          {memory && thresholds && <Meter value={memory.utilization} warnAt={thresholds.aggressive} dangerAt={thresholds.emergency} />}
          <div className="flex items-center justify-between">
            <span className="text-fg-subtle">Mode</span>
            {data ? <ModeBadge mode={data.effectiveMode} /> : <span className="text-fg-subtle">—</span>}
          </div>
          {data?.settings.gamingMode && (
            <div className="flex items-center gap-1.5 text-accent">
              <Gamepad2 className="h-3.5 w-3.5" /> Gaming Mode
            </div>
          )}
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        {/* Compact navigation for narrow windows, where the sidebar is hidden. */}
        <div className="sticky top-0 z-30 border-b border-line bg-ink-950 lg:hidden">
          <div className="flex items-center justify-between px-4 pt-3">
            <Brand compact />
            {data && <ModeBadge mode={data.effectiveMode} />}
          </div>
          <nav className="no-scrollbar flex gap-1 overflow-x-auto px-3 py-2.5">
            {NAV.map((n) => {
              const Icon = n.icon;
              const active = n === current;
              return (
                <a
                  key={n.path}
                  href={`#/${n.path}`}
                  aria-current={active ? 'page' : undefined}
                  className={cx(
                    'flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs transition-colors',
                    active ? 'bg-white/[0.07] font-medium text-fg' : 'text-fg-muted hover:bg-white/[0.05] hover:text-fg',
                  )}
                >
                  <Icon className={cx('h-3.5 w-3.5', active ? 'text-fg' : 'text-fg-subtle')} />
                  {n.label}
                </a>
              );
            })}
          </nav>
        </div>

        <div className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
          <h1 className="mb-6 text-xl font-semibold text-fg">{current.title}</h1>
          <div key={current.path}>
            {current.render()}
          </div>
        </div>
      </main>
    </div>
  );
}
