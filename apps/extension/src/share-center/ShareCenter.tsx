import { Download, History, Send } from 'lucide-react';
import { useState } from 'react';
import { AccountCard } from '../components/AccountCard';
import { cx } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useRoute } from '../hooks/useRoute';
import { HistoryPanel } from './HistoryPanel';
import { ReceivePanel } from './ReceivePanel';
import { SendPanel } from './SendPanel';
import { ShareSleepOffers } from './ShareSleepOffers';

type Tab = 'send' | 'receive' | 'history';

export function ShareCenter() {
  const { auth, loading } = useAuth();
  const { params } = useRoute();
  const preselected = (params.get('tabs') ?? '')
    .split(',')
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0);
  const initial: Tab = params.get('code') ? 'receive' : 'send';
  const [tab, setTab] = useState<Tab>(initial);

  if (!loading && !auth) {
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <AccountCard reason="Chrome profiles are isolated, so sharing goes through the RAM Guardian server. Sign in on both profiles or devices." />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ShareSleepOffers />
      <div className="inline-flex max-w-full overflow-x-auto rounded-xl border border-line bg-ink-900/80 p-1" role="tablist">
        {(
          [
            ['send', 'Send tabs', Send],
            ['receive', 'Receive tabs', Download],
            ['history', 'Transfers', History],
          ] as const
        ).map(([value, label, Icon]) => (
          <button
            key={value}
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={cx(
              'flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-all',
              tab === value ? 'bg-accent/15 text-fg shadow-[inset_0_0_0_1px_rgba(34,211,238,0.25)]' : 'text-fg-muted hover:bg-white/[0.04] hover:text-fg',
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>
      {tab === 'send' && <SendPanel preselected={preselected} preselectedWorkspace={params.get('workspace') ?? ''} />}
      {tab === 'receive' && <ReceivePanel initialCode={params.get('code') ?? ''} />}
      {tab === 'history' && <HistoryPanel />}
    </div>
  );
}
