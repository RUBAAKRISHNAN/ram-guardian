import { Ban, Globe, Pause, PlayCircle, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { useState } from 'react';
import type { OptimizationMode, TabState } from '../types';
import { Badge, cx } from './ui';

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#0d1730" />
      <path d="M16 5l9 3.5v6.8c0 5.6-3.8 9.9-9 11.7-5.2-1.8-9-6.1-9-11.7V8.5L16 5z" fill="none" stroke="#22d3ee" strokeWidth="2" strokeLinejoin="round" />
      <rect x="11" y="12" width="10" height="7" rx="1.5" fill="none" stroke="#3b82f6" strokeWidth="1.8" />
      <path d="M13 12v-1.6M16 12v-1.6M19 12v-1.6M13 19v1.6M16 19v1.6M19 19v1.6" stroke="#3b82f6" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function Brand({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <Logo size={compact ? 24 : 30} />
      <div className="leading-tight">
        <div className={cx('font-semibold tracking-tight text-fg', compact ? 'text-sm' : 'text-base')}>RAM Guardian</div>
        {!compact && <div className="text-2xs text-fg-subtle">Optimize · Control · Share</div>}
      </div>
    </div>
  );
}

const STATE_META: Record<TabState, { label: string; tone: 'default' | 'accent' | 'ok' | 'warn' | 'danger' | 'blue'; icon: typeof Zap }> = {
  ACTIVE: { label: 'Active', tone: 'ok', icon: Zap },
  AUTO_MANAGED: { label: 'Auto-managed', tone: 'blue', icon: Sparkles },
  PROTECTED: { label: 'Protected', tone: 'accent', icon: ShieldCheck },
  PAUSED: { label: 'Paused', tone: 'warn', icon: Pause },
  RESUMING: { label: 'Resuming', tone: 'ok', icon: PlayCircle },
  UNSUPPORTED: { label: 'Unsupported', tone: 'default', icon: Ban },
};

export function StateBadge({ state }: { state: TabState }) {
  const meta = STATE_META[state];
  const Icon = meta.icon;
  return (
    <Badge tone={meta.tone}>
      <Icon className="h-3 w-3" />
      {meta.label}
    </Badge>
  );
}

export const MODE_TONE: Record<OptimizationMode, 'ok' | 'blue' | 'warn' | 'danger'> = {
  NORMAL: 'ok',
  BALANCED: 'blue',
  AGGRESSIVE: 'warn',
  EMERGENCY: 'danger',
};

export function ModeBadge({ mode }: { mode: OptimizationMode }) {
  return <Badge tone={MODE_TONE[mode]}>{mode.charAt(0) + mode.slice(1).toLowerCase()}</Badge>;
}

export function Favicon({ url, size = 16 }: { url: string | null; size?: number }) {
  const [failed, setFailed] = useState(false);
  // Only show http(s) favicons; chrome:// and data: icons are not loadable or not trusted.
  const ok = !!url && /^https?:\/\//.test(url) && !failed;
  return ok ? (
    <img src={url!} width={size} height={size} alt="" className="shrink-0 rounded-sm" onError={() => setFailed(true)} referrerPolicy="no-referrer" />
  ) : (
    <Globe className="shrink-0 text-fg-subtle" style={{ width: size, height: size }} />
  );
}

/** Horizontal utilization meter with threshold-aware coloring. */
export function Meter({ value, warnAt = 75, dangerAt = 90 }: { value: number; warnAt?: number; dangerAt?: number }) {
  const color = value >= dangerAt ? 'bg-danger' : value >= warnAt ? 'bg-warn' : 'bg-accent';
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-700" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx('h-full rounded-full transition-[width] duration-500', color)} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}
