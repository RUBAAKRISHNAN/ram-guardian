import { MemoryStick, Send, ShieldCheck } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useStorageValue } from '../hooks/useStorage';
import { send } from '../services/messaging';
import { Logo } from './common';
import { Badge, Button, Toggle, cx } from './ui';

const POINTS = [
  { icon: MemoryStick, title: 'Frees memory', text: 'Unloads tabs you are not using. They reload when you click them.' },
  { icon: ShieldCheck, title: 'You stay in control', text: 'Keep any tab awake. Pinned and audio tabs are left alone.' },
  { icon: Send, title: 'Sends tabs anywhere', text: 'Move tabs to another profile or computer with a code.' },
];

/**
 * First-run screen: explains the purpose before anything else is shown. Memory unloading stays off unless the
 * user switches it on here (or later in Settings).
 */
export function Welcome({ compact = false }: { compact?: boolean }) {
  const [unload, setUnload] = useState(false);
  const [busy, setBusy] = useState(false);

  const done = async () => {
    setBusy(true);
    try {
      if (unload) await send({ type: 'updateSettings', patch: { autoUnload: true } });
      await chrome.storage.local.set({ welcomeDone: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cx('flex items-center justify-center', compact ? 'p-5' : 'min-h-screen p-6')}>
      <div className={cx('w-full animate-fade-in', compact ? '' : 'max-w-md')}>
        <div className="flex flex-col items-center text-center">
          <Logo size={compact ? 40 : 52} />
          <h1 className={cx('mt-4 font-semibold text-fg', compact ? 'text-lg' : 'text-2xl')}>Welcome to RAM Guardian</h1>
          <p className="mt-1.5 text-sm text-fg-muted">Keeps Chrome fast when you have lots of tabs open.</p>
        </div>

        <ul className={cx('space-y-4', compact ? 'mt-6' : 'mt-8')}>
          {POINTS.map(({ icon: Icon, title, text }) => (
            <Point key={title} icon={<Icon className="h-4 w-4" />} title={title} text={text} />
          ))}
        </ul>

        <div className={cx('flex items-center justify-between gap-4 rounded-lg border border-line px-4 py-3', compact ? 'mt-6' : 'mt-8')}>
          <div>
            <div className="flex items-center gap-2 text-sm text-fg">
              Unload idle tabs <Badge tone="ok">Recommended</Badge>
            </div>
            <div className="mt-0.5 text-xs text-fg-subtle">After 30 minutes unused. Change anytime.</div>
          </div>
          <Toggle label="Unload idle tabs" checked={unload} onChange={setUnload} />
        </div>

        <Button variant="primary" className={cx('w-full', compact ? 'mt-4' : 'mt-5 h-10')} loading={busy} onClick={done}>
          Continue
        </Button>
      </div>
    </div>
  );
}

function Point({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.05] text-fg-muted">{icon}</span>
      <div>
        <div className="text-sm font-medium text-fg">{title}</div>
        <div className="text-xs leading-relaxed text-fg-subtle">{text}</div>
      </div>
    </li>
  );
}

/** `undefined` while loading, then whether the first-run screen was completed. */
export function useWelcomeDone(): boolean | undefined {
  return useStorageValue<boolean>('welcomeDone', false);
}
