import { BarChart3, FolderOpen, LayoutDashboard, ListTree, Settings as SettingsIcon, Share2 } from 'lucide-react';
import { Analytics } from '../analytics/Analytics';
import { Brand, ModeBadge } from '../components/common';
import { cx } from '../components/ui';
import { useRoute } from '../hooks/useRoute';
import { useSnapshot } from '../hooks/useSnapshot';
import { Settings } from '../settings/Settings';
import { ShareCenter } from '../share-center/ShareCenter';
import { TabManager } from '../tab-manager/TabManager';
import { WorkspaceManager } from '../workspaces/WorkspaceManager';
import { Overview } from './Overview';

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

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-56 shrink-0 flex-col border-r border-line bg-ink-900 px-3 py-4">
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
                  'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors',
                  active ? 'bg-ink-700 text-fg' : 'text-fg-muted hover:bg-ink-800 hover:text-fg',
                )}
              >
                <Icon className={cx('h-4 w-4', active ? 'text-accent' : 'text-fg-subtle')} />
                {n.label}
              </a>
            );
          })}
        </nav>
        <div className="mt-auto rounded-lg border border-line bg-ink-850 p-3 text-xs">
          <div className="label mb-1.5">Effective mode</div>
          {data ? <ModeBadge mode={data.effectiveMode} /> : <span className="text-fg-subtle">—</span>}
          {data?.settings.gamingMode && <div className="mt-2 text-accent">Gaming Mode on</div>}
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 border-b border-line bg-ink-950/90 px-6 py-3.5 backdrop-blur">
          <h1 className="text-lg font-semibold tracking-tight">{current.title}</h1>
        </header>
        <div className="mx-auto max-w-[1400px] p-6">{current.render()}</div>
      </main>
    </div>
  );
}
