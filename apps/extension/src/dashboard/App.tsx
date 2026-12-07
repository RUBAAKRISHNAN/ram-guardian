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

const NAV = [
  { path: '', label: 'Dashboard', icon: LayoutDashboard, title: 'Dashboard', description: 'Live memory, tab activity and what the engine is doing.', render: () => <Overview /> },
  { path: 'tabs', label: 'Tab Manager', icon: ListTree, title: 'Tab Manager', description: 'Search, protect, pause and share your open tabs.', render: () => <TabManager /> },
  { path: 'share', label: 'Share Center', icon: Share2, title: 'Share Center', description: 'Send tabs to another Chrome profile or device with a one-time code.', render: () => <ShareCenter /> },
  { path: 'workspaces', label: 'Workspaces', icon: FolderOpen, title: 'Workspaces', description: 'Save sets of tabs and reopen them whenever you need them.', render: () => <WorkspaceManager /> },
  { path: 'analytics', label: 'Analytics', icon: BarChart3, title: 'Analytics', description: 'Memory history and optimization activity over time.', render: () => <Analytics /> },
  { path: 'settings', label: 'Settings', icon: SettingsIcon, title: 'Settings', description: 'Tune automatic management, protection, permissions and sharing.', render: () => <Settings /> },
];

export function App() {
  const { path } = useRoute();
  const { data } = useSnapshot();
  const current = NAV.find((n) => n.path === path) ?? NAV[0]!;
  const memory = data?.memory;
  const thresholds = data?.settings.memoryThresholds;

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-ink-950/60 px-3 py-5 backdrop-blur-xl lg:flex">
        <div className="px-2 pb-6">
          <Brand />
        </div>
        <div className="label px-3 pb-2">Menu</div>
        <nav className="space-y-1">
          {NAV.map((n) => {
            const Icon = n.icon;
            const active = n === current;
            return (
              <a
                key={n.path}
                href={`#/${n.path}`}
                aria-current={active ? 'page' : undefined}
                className={cx(
                  'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all',
                  active
                    ? 'bg-gradient-to-r from-accent/15 via-accent-blue/10 to-transparent text-fg shadow-[inset_0_0_0_1px_rgba(34,211,238,0.18)]'
                    : 'text-fg-muted hover:bg-white/[0.04] hover:text-fg',
                )}
              >
                {active && <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-brand-gradient" />}
                <Icon className={cx('h-4 w-4 transition-colors', active ? 'text-accent' : 'text-fg-subtle group-hover:text-fg-muted')} />
                {n.label}
              </a>
            );
          })}
        </nav>

        <div className="surface mt-auto space-y-3 rounded-2xl p-3.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="label">System memory</span>
            <span className="num font-semibold text-fg">{memory ? `${memory.utilization}%` : '—'}</span>
          </div>
          {memory && thresholds && <Meter value={memory.utilization} warnAt={thresholds.aggressive} dangerAt={thresholds.emergency} />}
          <div className="flex items-center justify-between border-t border-line pt-3">
            <span className="label">Effective mode</span>
            {data ? <ModeBadge mode={data.effectiveMode} /> : <span className="text-fg-subtle">—</span>}
          </div>
          {data?.settings.gamingMode && (
            <div className="flex items-center gap-1.5 text-accent">
              <Gamepad2 className="h-3.5 w-3.5" /> Gaming Mode on
            </div>
          )}
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        {/* Compact navigation for narrow windows, where the sidebar is hidden. */}
        <div className="sticky top-0 z-30 border-b border-line bg-ink-950/85 backdrop-blur-xl lg:hidden">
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
                    'flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors',
                    active ? 'bg-accent/15 text-fg shadow-[inset_0_0_0_1px_rgba(34,211,238,0.25)]' : 'text-fg-muted hover:bg-white/[0.05] hover:text-fg',
                  )}
                >
                  <Icon className={cx('h-3.5 w-3.5', active ? 'text-accent' : 'text-fg-subtle')} />
                  {n.label}
                </a>
              );
            })}
          </nav>
        </div>

        <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <header className="mb-6 animate-fade-in">
            <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px]">{current.title}</h1>
            <p className="mt-1 text-sm text-fg-muted">{current.description}</p>
          </header>
          <div key={current.path} className="animate-fade-in">
            {current.render()}
          </div>
        </div>
      </main>
    </div>
  );
}
