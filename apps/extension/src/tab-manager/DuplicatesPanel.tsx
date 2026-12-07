import { Copy, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Favicon, StateBadge } from '../components/common';
import { useToast } from '../components/Toast';
import { Button, Card, CardHeader, Checkbox, ConfirmDialog, EmptyState } from '../components/ui';
import { send } from '../services/messaging';
import type { TabView } from '../types';
import { findDuplicates, tabsToClose, type KeepStrategy } from '../utils/duplicates';

export function DuplicatesPanel({ tabs, onChanged }: { tabs: TabView[]; onChanged: () => void }) {
  const toast = useToast();
  const groups = useMemo(() => findDuplicates(tabs), [tabs]);
  const [marked, setMarked] = useState<Set<number>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const applyStrategy = (strategy: KeepStrategy) => setMarked(new Set(groups.flatMap((g) => tabsToClose(g, strategy))));

  const close = async () => {
    setBusy(true);
    try {
      const n = await send<number>({ type: 'closeTabs', tabIds: [...marked], confirmed: true });
      toast.success(`Closed ${n} duplicate tab(s)`);
      setMarked(new Set());
      setConfirm(false);
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not close tabs');
    } finally {
      setBusy(false);
    }
  };

  const extra = groups.reduce((n, g) => n + g.tabs.length - 1, 0);

  return (
    <div id="duplicates">
      <Card>
        <CardHeader
          icon={<Copy className="h-4 w-4" />}
          title="Duplicate tabs"
          subtitle={groups.length ? `${groups.length} URL(s) open more than once · ${extra} extra tab(s)` : 'Compared by normalized URL'}
          actions={
            groups.length > 0 && (
              <>
                <Button size="sm" variant="ghost" onClick={() => applyStrategy('newest')}>
                  Keep newest
                </Button>
                <Button size="sm" variant="ghost" onClick={() => applyStrategy('oldest')}>
                  Keep oldest
                </Button>
                <Button size="sm" variant="danger" disabled={marked.size === 0} icon={<X className="h-3.5 w-3.5" />} onClick={() => setConfirm(true)}>
                  Close {marked.size || ''}
                </Button>
              </>
            )
          }
        />
        {groups.length === 0 ? (
          <EmptyState icon={<Copy className="h-5 w-5" />} title="No duplicate tabs" body="Every open page is unique." />
        ) : (
          <div className="divide-y divide-line">
            {groups.map((g) => (
              <div key={g.key} className="px-4 py-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="truncate text-xs text-fg-muted">{g.key}</span>
                  <span className="text-2xs text-fg-subtle">{g.tabs.length} copies</span>
                </div>
                <ul className="space-y-1">
                  {g.tabs.map((t) => (
                    <li key={t.id} className="flex items-center gap-2.5 rounded-md px-2 py-1 hover:bg-ink-850">
                      <Checkbox
                        label={`Mark ${t.title} for closing`}
                        checked={marked.has(t.id)}
                        onChange={(on) =>
                          setMarked((s) => {
                            const n = new Set(s);
                            if (on) n.add(t.id);
                            else n.delete(t.id);
                            return n;
                          })
                        }
                      />
                      <Favicon url={t.favIconUrl} size={14} />
                      <span className="min-w-0 flex-1 truncate text-xs">{t.title}</span>
                      <span className="text-2xs text-fg-subtle">#{t.id}</span>
                      <StateBadge state={t.state} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>
      <ConfirmDialog
        open={confirm}
        danger
        title="Close duplicate tabs?"
        body={`${marked.size} tab(s) will be closed. One copy of each page stays open. This cannot be undone from RAM Guardian (use Chrome's history to reopen).`}
        confirmLabel="Close tabs"
        loading={busy}
        onCancel={() => setConfirm(false)}
        onConfirm={close}
      />
    </div>
  );
}
