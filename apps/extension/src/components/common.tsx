import { Ban, Globe, Pause, PlayCircle, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { useId, useState } from 'react';
import type { OptimizationMode, TabState } from '../types';
import { Badge, cx } from './ui';

export function Logo({ size = 28 }: { size?: number }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0 drop-shadow-[0_4px_12px_rgba(34,211,238,0.35)]">
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0f1a33" />
          <stop offset="1" stopColor="#141a3a" />
        </linearGradient>
        <linearGradient id={`${id}-st`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22d3ee" />
          <stop offset="0.55" stopColor="#60a5fa" />
          <stop offset="1" stopColor="#a78bfa" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${id}-bg)`} />
      <rect x="0.5" y="0.5" width="31" height="31" rx="8.5" fill="none" stroke="rgba(148,163,209,0.18)" />
      <path d="M16 5l9 3.5v6.8c0 5.6-3.8 9.9-9 11.7-5.2-1.8-9-6.1-9-11.7V8.5L16 5z" fill="none" stroke={`url(#${id}-st)`} strokeWidth="2" strokeLinejoin="round" />
      <rect x="11" y="12" width="10" height="7" rx="1.5" fill="none" stroke={`url(#${id}-st)`} strokeWidth="1.8" />
      <path d="M13 12v-1.6M16 12v-1.6M19 12v-1.6M13 19v1.6M16 19v1.6M19 19v1.6" stroke={`url(#${id}-st)`} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function Brand({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <Logo size={compact ? 24 : 30} />
      <div className="leading-tight">
        <div className={cx('font-semibold tracking-tight text-fg', compact ? 'text-sm' : 'text-[15px]')}>RAM Guardian</div>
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
    ok: 'bg-gradient-to-r from-accent to-accent-blue',
    warn: 'bg-gradient-to-r from-amber-300 to-warn',
    danger: 'bg-gradient-to-r from-warn to-danger',
  }[tone];
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx('h-full rounded-full transition-[width] duration-700 ease-out', color)} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

const RING_COLORS: Record<LoadTone, [string, string]> = {
  ok: ['#22d3ee', '#60a5fa'],
  warn: ['#fde68a', '#fbbf24'],
  danger: ['#fbbf24', '#fb7185'],
};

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
  const id = useId();
  const tone = loadTone(value, warnAt, dangerAt);
  const [from, to] = RING_COLORS[tone];
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.min(100, Math.max(0, value));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="meter" aria-label="Memory utilization" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={from} />
            <stop offset="1" stopColor={to} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(148,163,209,0.10)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${id}-g)`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          style={{ transition: 'stroke-dashoffset 700ms ease-out', filter: `drop-shadow(0 0 6px ${to}66)` }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={cx('num font-semibold tracking-tight', LOAD_TEXT[tone], size >= 110 ? 'text-3xl' : 'text-xl')}>
          {Number.isInteger(pct) ? pct : pct.toFixed(1)}
          <span className="text-[0.55em] text-fg-muted">%</span>
        </span>
        {caption && <span className="text-2xs uppercase tracking-wider text-fg-subtle">{caption}</span>}
      </div>
    </div>
  );
}
