import type { DailyCounters, EngineEvent, MemorySample, OptimizationEventType } from '../types';

export interface DailyRow {
  day: string;
  label: string;
  paused: number;
  resumed: number;
  managed: number;
  memoryAvg: number | null;
  memoryMax: number | null;
}

const PAUSED: OptimizationEventType[] = ['tab_paused', 'manual_pause'];
const RESUMED: OptimizationEventType[] = ['tab_resumed', 'manual_resume'];

function sum(c: DailyCounters, keys: OptimizationEventType[]): number {
  return keys.reduce((n, k) => n + (c[k] ?? 0), 0);
}

function shiftDay(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const date = new Date(y, m - 1, d + delta);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Last `days` days ending today, with empty days filled in. */
export function dailySeries(daily: Record<string, DailyCounters>, today: string, days: number): DailyRow[] {
  const rows: DailyRow[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = shiftDay(today, -i);
    const c = daily[day] ?? {};
    const [, m, d] = day.split('-');
    rows.push({
      day,
      label: `${Number(m)}/${Number(d)}`,
      paused: sum(c, PAUSED),
      resumed: sum(c, RESUMED),
      managed: c.tab_auto_managed ?? 0,
      memoryAvg: c.memoryAvg ?? null,
      memoryMax: c.memoryMax ?? null,
    });
  }
  return rows;
}

export interface WeeklyRow {
  label: string;
  paused: number;
  resumed: number;
  managed: number;
}

/** Groups the last `weeks` x 7 days into week buckets (oldest first). */
export function weeklySeries(daily: Record<string, DailyCounters>, today: string, weeks: number): WeeklyRow[] {
  const days = dailySeries(daily, today, weeks * 7);
  const out: WeeklyRow[] = [];
  for (let w = 0; w < weeks; w++) {
    const slice = days.slice(w * 7, w * 7 + 7);
    out.push({
      label: `Week of ${slice[0]!.label}`,
      paused: slice.reduce((n, r) => n + r.paused, 0),
      resumed: slice.reduce((n, r) => n + r.resumed, 0),
      managed: slice.reduce((n, r) => n + r.managed, 0),
    });
  }
  return out;
}

export function totals(daily: Record<string, DailyCounters>): Partial<Record<OptimizationEventType, number>> {
  const out: Partial<Record<OptimizationEventType, number>> = {};
  for (const c of Object.values(daily)) {
    for (const [k, v] of Object.entries(c)) {
      if (k.startsWith('memory') || k === 'tabsMax' || typeof v !== 'number') continue;
      const key = k as OptimizationEventType;
      out[key] = (out[key] ?? 0) + v;
    }
  }
  return out;
}

/** Downsamples memory samples for charting (keeps at most `max` points, averaging buckets). */
export function downsample(samples: MemorySample[], max: number): MemorySample[] {
  if (samples.length <= max) return samples;
  const size = Math.ceil(samples.length / max);
  const out: MemorySample[] = [];
  for (let i = 0; i < samples.length; i += size) {
    const bucket = samples.slice(i, i + size);
    const avg = (f: (s: MemorySample) => number) => bucket.reduce((n, s) => n + f(s), 0) / bucket.length;
    out.push({
      t: bucket[bucket.length - 1]!.t,
      capacity: avg((s) => s.capacity),
      available: avg((s) => s.available),
      utilization: Math.round(avg((s) => s.utilization) * 10) / 10,
    });
  }
  return out;
}

export interface ImpactEstimate {
  eventType: OptimizationEventType;
  t: number;
  before: number;
  after: number;
  delta: number;
}

const IMPACT_EVENTS: OptimizationEventType[] = ['optimize_now', 'gaming_mode_on', 'tabs_unloaded', 'duplicates_closed'];
const WINDOW_MS = 5 * 60_000;

/**
 * Estimated system-wide impact: average utilization in the 5 minutes before vs after an
 * optimization event. Correlational only — other programs also change memory use — so the UI
 * must label it as an estimate. Requires at least one sample on each side.
 */
export function estimateImpact(events: EngineEvent[], samples: MemorySample[]): ImpactEstimate[] {
  const out: ImpactEstimate[] = [];
  for (const e of events) {
    if (!IMPACT_EVENTS.includes(e.type)) continue;
    const before = samples.filter((s) => s.t >= e.t - WINDOW_MS && s.t < e.t);
    const after = samples.filter((s) => s.t > e.t && s.t <= e.t + WINDOW_MS);
    if (!before.length || !after.length) continue;
    const avg = (xs: MemorySample[]) => xs.reduce((n, s) => n + s.utilization, 0) / xs.length;
    const b = Math.round(avg(before) * 10) / 10;
    const a = Math.round(avg(after) * 10) / 10;
    out.push({ eventType: e.type, t: e.t, before: b, after: a, delta: Math.round((a - b) * 10) / 10 });
  }
  return out;
}
