import { hostnameOf } from '@ram-guardian/shared';
import {
  Copy,
  ExternalLink,
  FolderPlus,
  Globe,
  MoreHorizontal,
  Pause,
  Play,
  PowerOff,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  ShieldOff,
  Sparkles,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Favicon, StateBadge } from '../components/common';
import { useToast } from '../components/Toast';
import { Badge, Button, Card, CardHeader, Checkbox, ConfirmDialog, Dialog, Dropdown, EmptyState, ErrorState, Input, Select, Spinner, Tooltip, cx } from '../components/ui';
import { navigate, useRoute } from '../hooks/useRoute';
import { useSnapshot } from '../hooks/useSnapshot';
import { BackgroundError, send } from '../services/messaging';
import { collectTabs } from '../services/tabs';
import { createWorkspace } from '../stores/workspaceStore';
import type { ManageResult, TabRuleValue, TabState, TabView } from '../types';
import { formatDuration } from '../utils/format';
import { summarizeResults } from '../utils/results';
import { DuplicatesPanel } from './DuplicatesPanel';

type Filter = 'ALL' | TabState;

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: 'ALL', label: 'All states' },
  { value: 'ACTIVE', label: 'Viewing now' },
  { value: 'AUTO_MANAGED', label: 'Auto-managed' },
  { value: 'PAUSED', label: 'Paused' },
  { value: 'PROTECTED', label: 'Protected' },
  { value: 'UNLOADED', label: 'Unloaded' },
  { value: 'UNSUPPORTED', label: 'Unsupported' },
];

export function TabManager({ compact = false }: { compact?: boolean }) {
  const { data, error, refresh } = useSnapshot();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('ALL');
  // Dashboard tiles link here as #/tabs?state=UNLOADED etc.
  const { params } = useRoute();
  const stateParam = params.get('state');
  useEffect(() => {
    if (compact) return;
    setFilter(FILTERS.some((f) => f.value === stateParam) ? (stateParam as Filter) : 'ALL');
  }, [stateParam, compact]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [override, setOverride] = useState<number[] | null>(null);
  const [unload, setUnload] = useState<number[] | null>(null);
  const [saveAs, setSaveAs] = useState<number[] | null>(null);
  const [workspaceName, setWorkspaceName] = useState('');
  const [busy, setBusy] = useState(false);

  const tabs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.tabs ?? []).filter(
      (t) => (filter === 'ALL' || t.state === filter) && (!q || t.title.toLowerCase().includes(q) || t.url.toLowerCase().includes(q)),
    );
  }, [data, query, filter]);

  const windows = useMemo(() => {
    const map = new Map<number, TabView[]>();
    for (const t of tabs) map.set(t.windowId, [...(map.get(t.windowId) ?? []), t]);
    return [...map.entries()];
  }, [tabs]);

  if (error) return <ErrorState message={error} onRetry={refresh} />;
  if (!data) return <Spinner label="Loading tabs" />;

  const ids = [...selected].filter((id) => data.tabs.some((t) => t.id === id));
  const allVisibleSelected = tabs.length > 0 && tabs.every((t) => selected.has(t.id));

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const setRule = (tabIds: number[], rule: TabRuleValue | null) =>
    run(async () => {
      await send({ type: 'setTabRule', tabIds, rule });
      toast.success(
        rule === 'protected'
          ? `Keeping ${tabIds.length} tab(s) awake: never paused or unloaded`
          : rule === 'allow'
            ? 'Automatic management allowed'
            : `Released ${tabIds.length} tab(s)`,
      );
    });

  const protectSite = (tab: TabView, protect: boolean) =>
    run(async () => {
      const host = hostnameOf(tab.url);
      if (!host) throw new Error('This page has no website to protect');
      await send({ type: 'setDomainRule', pattern: host, protect });
      toast.success(protect ? `${host} will never be paused` : `${host} removed from protected websites`);
    });

  const pause = (tabIds: number[], overrideProtection = false) =>
    run(async () => {
      try {
        const results = await send<ManageResult[]>({ type: 'pauseTabs', tabIds, overrideProtection });
        toast.success(summarizeResults(results));
      } catch (e) {
        if (e instanceof BackgroundError && e.needsConfirmation) setOverride(tabIds);
        else throw e;
      }
    });

  const resume = (tabIds: number[]) =>
    run(async () => {
      const results = await send<ManageResult[]>({ type: 'resumeTabs', tabIds });
      toast.success(`Resumed ${results.length} tab(s)`);
    });

  const share = (tabIds: number[]) => navigate(`share?tabs=${tabIds.join(',')}`);

  const toggle = (id: number, on: boolean) =>
    setSelected((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });

  const rowMenu = (tab: TabView) => [
    { label: 'Go to tab', icon: <ExternalLink className="h-3.5 w-3.5" />, onSelect: () => void send({ type: 'focusTab', tabId: tab.id }) },
    { label: 'Never pause this tab', icon: <ShieldCheck className="h-3.5 w-3.5" />, onSelect: () => setRule([tab.id], 'protected'), disabled: tab.rule === 'protected' },
    tab.domainProtected
      ? { label: 'Remove website protection', icon: <ShieldOff className="h-3.5 w-3.5" />, onSelect: () => protectSite(tab, false) }
      : { label: 'Never pause this website', icon: <Globe className="h-3.5 w-3.5" />, onSelect: () => protectSite(tab, true), disabled: !hostnameOf(tab.url) },
    { label: 'Allow automatic management', icon: <Sparkles className="h-3.5 w-3.5" />, onSelect: () => setRule([tab.id], 'allow'), disabled: tab.rule === 'allow' },
    { label: 'Reset protection', icon: <RotateCcw className="h-3.5 w-3.5" />, onSelect: () => setRule([tab.id], null), disabled: tab.rule === null },
    { label: 'Pause now', icon: <Pause className="h-3.5 w-3.5" />, onSelect: () => pause([tab.id]), disabled: tab.active || tab.state === 'PAUSED' || tab.state === 'UNSUPPORTED' },
    { label: 'Resume', icon: <Play className="h-3.5 w-3.5" />, onSelect: () => resume([tab.id]), disabled: tab.state !== 'PAUSED' },
    { label: 'Share tab', icon: <Send className="h-3.5 w-3.5" />, onSelect: () => share([tab.id]), disabled: !/^https?:/.test(tab.url) },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Open tabs"
          subtitle={`${data.counts.total} tabs · ${data.counts.unloaded} unloaded · ${data.counts.protected} protected`}
          actions={
            !compact && (
              <Button size="sm" variant="ghost" icon={<Copy className="h-3.5 w-3.5" />} onClick={() => document.getElementById('duplicates')?.scrollIntoView({ behavior: 'smooth' })}>
                Duplicates
              </Button>
            )
          }
        />
        <div className={cx('flex gap-2 border-b border-line px-4 py-3', compact ? 'flex-col' : 'flex-wrap items-center')}>
          <Input
            className={compact ? 'w-full' : 'min-w-[220px] flex-1'}
            icon={<Search className="h-4 w-4" />}
            placeholder="Search titles and URLs"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search tabs"
          />
          <Select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} aria-label="Filter by state" className={compact ? 'w-full' : 'w-44'}>
            {FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </Select>
        </div>

        {ids.length > 0 && (
          <div className="flex animate-fade-in flex-wrap items-center gap-1.5 border-b border-accent/20 bg-accent/[0.04] px-4 py-2.5">
            <span className="mr-1 rounded-full bg-accent/15 px-2 py-0.5 text-xs font-medium text-accent">{ids.length} selected</span>
            <Button size="sm" disabled={busy} icon={<ShieldCheck className="h-3.5 w-3.5" />} onClick={() => setRule(ids, 'protected')}>
              Keep awake
            </Button>
            <Button size="sm" disabled={busy} icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => setRule(ids, null)}>
              Release
            </Button>
            <Button size="sm" disabled={busy} icon={<Pause className="h-3.5 w-3.5" />} onClick={() => pause(ids)}>
              Pause
            </Button>
            <Button size="sm" disabled={busy} icon={<Play className="h-3.5 w-3.5" />} onClick={() => resume(ids)}>
              Resume
            </Button>
            <Button size="sm" disabled={busy} icon={<Send className="h-3.5 w-3.5" />} onClick={() => share(ids)}>
              Share
            </Button>
            <Button size="sm" disabled={busy} icon={<FolderPlus className="h-3.5 w-3.5" />} onClick={() => setSaveAs(ids)}>
              Save workspace
            </Button>
            {!compact && (
              <Button size="sm" variant="danger" disabled={busy} icon={<PowerOff className="h-3.5 w-3.5" />} onClick={() => setUnload(ids)}>
                Unload
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
          </div>
        )}

        {tabs.length === 0 ? (
          <EmptyState title="No tabs match" />
        ) : (
          <div>
            <div className="flex items-center gap-3 px-4 py-2 text-2xs text-fg-subtle">
              <Checkbox
                label="Select all visible tabs"
                checked={allVisibleSelected}
                indeterminate={!allVisibleSelected && tabs.some((t) => selected.has(t.id))}
                onChange={(on) => setSelected(on ? new Set(tabs.map((t) => t.id)) : new Set())}
              />
              <span>Select all</span>
            </div>
            {windows.map(([windowId, list], wi) => (
              <div key={windowId}>
                {windows.length > 1 && <div className="label border-t border-line bg-white/[0.02] px-4 py-2">Window {wi + 1}</div>}
                <ul className="divide-y divide-line border-t border-line">
                  {list.map((tab) => (
                    <TabRow
                      key={tab.id}
                      tab={tab}
                      compact={compact}
                      selected={selected.has(tab.id)}
                      onSelect={(on) => toggle(tab.id, on)}
                      onKeepAwake={() => setRule([tab.id], tab.rule === 'protected' ? null : 'protected')}
                      menu={rowMenu(tab)}
                    />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>

      {!compact && <DuplicatesPanel tabs={data.tabs} onChanged={refresh} />}

      <ConfirmDialog
        open={override !== null}
        title="Override protection?"
        body="Some selected tabs are protected. Pause them anyway? Tabs playing audio are never paused."
        confirmLabel="Pause anyway"
        onCancel={() => setOverride(null)}
        onConfirm={() => {
          const tabIds = override ?? [];
          setOverride(null);
          void pause(tabIds, true);
        }}
      />

      <ConfirmDialog
        open={unload !== null}
        danger
        title="Unload tabs to free memory?"
        body={
          <>
            Chrome will unload {unload?.length ?? 0} tab(s) from memory. They stay in your tab strip and reload when you click them, which
            <strong className="text-fg"> loses unsaved form input and scroll position</strong>. Protected tabs are skipped.
          </>
        }
        confirmLabel="Unload"
        loading={busy}
        onCancel={() => setUnload(null)}
        onConfirm={() =>
          run(async () => {
            const n = await send<number>({ type: 'unloadTabs', tabIds: unload ?? [], confirmed: true });
            setUnload(null);
            toast.success(`Unloaded ${n} tab(s)`);
          })
        }
      />

      <Dialog
        open={saveAs !== null}
        onClose={() => setSaveAs(null)}
        title="Save as workspace"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSaveAs(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!workspaceName.trim()}
              loading={busy}
              onClick={() =>
                run(async () => {
                  const { payload, skipped } = await collectTabs(saveAs ?? []);
                  if (payload.length === 0) throw new Error('None of the selected tabs can be saved (browser pages are skipped).');
                  const { syncError } = await createWorkspace(workspaceName, payload);
                  toast.success(`Saved ${payload.length} tab(s) to “${workspaceName.trim()}”${skipped ? `, skipped ${skipped} browser page(s)` : ''}`);
                  if (syncError) toast.error(`Saved locally; cloud sync failed: ${syncError}`);
                  setSaveAs(null);
                  setWorkspaceName('');
                })
              }
            >
              Save
            </Button>
          </>
        }
      >
        <label className="label mb-1.5 block" htmlFor="ws-name">
          Workspace name
        </label>
        <Input id="ws-name" placeholder="e.g. Research" value={workspaceName} onChange={(e) => setWorkspaceName(e.target.value)} maxLength={100} />
        <p className="mt-2 text-xs">Saves {saveAs?.length ?? 0} tab URL(s), their order, pinned state and tab groups.</p>
      </Dialog>
    </div>
  );
}

function TabRow({
  tab,
  compact,
  selected,
  onSelect,
  onKeepAwake,
  menu,
}: {
  tab: TabView;
  compact: boolean;
  selected: boolean;
  onSelect: (on: boolean) => void;
  onKeepAwake: () => void;
  menu: Parameters<typeof Dropdown>[0]['items'];
}) {
  const kept = tab.rule === 'protected';
  return (
    <li
      className={cx(
        'group relative flex items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.03]',
        selected && 'bg-accent/[0.06] shadow-[inset_2px_0_0_0_#4c8dff]',
      )}
    >
      <Checkbox label={`Select ${tab.title}`} checked={selected} onChange={onSelect} />
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-white/[0.03]">
        <Favicon url={tab.favIconUrl} />
      </span>
      <button className="min-w-0 flex-1 text-left" onClick={() => void send({ type: 'focusTab', tabId: tab.id })} title={tab.reason}>
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-fg group-hover:text-white">{tab.title}</span>
          {tab.pinned && <Badge>Pinned</Badge>}
          {tab.audible && <Badge tone="accent">Audio</Badge>}
          {tab.rule === 'allow' && <Badge tone="blue">Allowed</Badge>}
        </div>
        <div className="truncate text-xs text-fg-subtle">{compact ? hostnameOf(tab.url) ?? tab.url : tab.url}</div>
      </button>
      {!compact && <span className="num hidden w-16 shrink-0 text-right text-xs text-fg-subtle sm:inline">{tab.active ? '—' : formatDuration(tab.idleMs)}</span>}
      <StateBadge state={tab.state} />
      <Tooltip text={kept ? 'Kept awake. Click to release' : 'Keep awake: never pause or unload'}>
        <button
          type="button"
          aria-label={`Keep ${tab.title} awake`}
          aria-pressed={kept}
          onClick={onKeepAwake}
          className={cx(
            'rounded-md p-1.5 transition-colors',
            kept ? 'bg-accent/15 text-accent' : 'text-fg-subtle/60 hover:bg-white/[0.06] hover:text-fg',
          )}
        >
          <ShieldCheck className="h-4 w-4" />
        </button>
      </Tooltip>
      <Dropdown trigger={<Button variant="ghost" size="sm" aria-label="Tab actions" className="!px-1.5" icon={<MoreHorizontal className="h-4 w-4" />} />} items={menu} />
    </li>
  );
}
