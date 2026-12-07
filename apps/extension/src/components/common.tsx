import { Ban, Globe, MemoryStick, Pause, PlayCircle, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { useState } from 'react';
import type { OptimizationMode, TabState } from '../types';
import { Badge, cx } from './ui';

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <rect width="32" height="32" rx="8" fill="#4c8dff" />
      <path d="M16 6l8 3.1v6.1c0 5-3.4 8.8-8 10.4-4.6-1.6-8-5.4-8-10.4V9.1L16 6z" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
      <rect x="12" y="12.5" width="8" height="5.5" rx="1" fill="#fff" />
    </svg>
  );
}

export function Brand({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <Logo size={compact ? 22 : 26} />
      <div className="leading-tight">
        <div className={cx('font-semibold tracking-tight text-fg', compact ? 'text-sm' : 'text-[15px]')}>RAM Guardian</div>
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
  UNLOADED: { label: 'Unloaded', tone: 'ok', icon: MemoryStick },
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

export type LoadTone = 'ok' | 'warn' | 'danger';

/** Threshold-aware tone for a utilization percentage; shared by meters, gauges and numbers so they always agree. */
export function loadTone(value: number, warnAt = 75, dangerAt = 90): LoadTone {
  return value >= dangerAt ? 'danger' : value >= warnAt ? 'warn' : 'ok';
}

const LOAD_TEXT: Record<LoadTone, string> = { ok: 'text-accent', warn: 'text-warn', danger: 'text-danger' };
export const loadTextClass = (tone: LoadTone) => LOAD_TEXT[tone];

/** Horizontal utilization meter with threshold-aware coloring. */
export function Meter({ value, warnAt = 75, dangerAt = 90 }: { value: number; warnAt?: number; dangerAt?: number }) {
  const tone = loadTone(value, warnAt, dangerAt);
  const color = {
    ok: 'bg-accent',
    warn: 'bg-warn',
    danger: 'bg-danger',
  }[tone];
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx('h-full rounded-full transition-[width] duration-700 ease-out', color)} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

const RING_COLORS: Record<LoadTone, string> = { ok: '#4c8dff', warn: '#f5b74f', danger: '#f2696f' };

/** Circular utilization gauge. Purely visual: the value comes from chrome.system.memory. */
export function RingGauge({
  value,
  warnAt = 75,
  dangerAt = 90,
  size = 132,
  stroke = 11,
  caption,
}: {
  value: number;
  warnAt?: number;
  dangerAt?: number;
  size?: number;
  stroke?: number;
  caption?: string;
}) {
  const tone = loadTone(value, warnAt, dangerAt);
  const color = RING_COLORS[tone];
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.min(100, Math.max(0, value));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="meter" aria-label="Memory utilization" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          style={{ transition: 'stroke-dashoffset 700ms ease-out' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={cx('num font-semibold text-fg', size >= 110 ? 'text-3xl' : 'text-xl')}>
          {Number.isInteger(pct) ? pct : pct.toFixed(1)}
          <span className="text-[0.55em] text-fg-muted">%</span>
        </span>
        {caption && <span className="text-2xs uppercase tracking-wider text-fg-subtle">{caption}</span>}
      </div>
    </div>
  );
}
