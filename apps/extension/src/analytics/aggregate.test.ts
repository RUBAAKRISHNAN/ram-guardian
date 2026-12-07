import { describe, expect, it } from 'vitest';
import type { EngineEvent, MemorySample } from '../types';
import { dailySeries, downsample, estimateImpact, totals, weeklySeries } from './aggregate';

describe('analytics aggregation', () => {
  const daily = {
    '2026-11-01': { tab_paused: 3, manual_pause: 1, tab_resumed: 2, memoryAvg: 55 },
    '2026-11-03': { tab_auto_managed: 4, memoryMax: 80 },
  };

  it('fills missing days and sums pause/resume types', () => {
    const rows = dailySeries(daily, '2026-11-03', 3);
    expect(rows.map((r) => r.day)).toEqual(['2026-11-01', '2026-11-02', '2026-11-03']);
    expect(rows[0]).toMatchObject({ paused: 4, resumed: 2, memoryAvg: 55 });
    expect(rows[1]).toMatchObject({ paused: 0, memoryAvg: null });
    expect(rows[2]).toMatchObject({ managed: 4, memoryMax: 80 });
  });

  it('crosses month boundaries', () => {
    expect(dailySeries({}, '2026-03-01', 2).map((r) => r.day)).toEqual(['2026-02-28', '2026-03-01']);
  });

  it('builds weekly buckets', () => {
    const weeks = weeklySeries(daily, '2026-11-03', 2);
    expect(weeks).toHaveLength(2);
    expect(weeks[1]!.paused).toBe(4);
  });

  it('totals event counters but not memory fields', () => {
    expect(totals(daily)).toEqual({ tab_paused: 3, manual_pause: 1, tab_resumed: 2, tab_auto_managed: 4 });
  });

  it('downsamples to at most max points', () => {
    const s: MemorySample[] = Array.from({ length: 100 }, (_, i) => ({ t: i, capacity: 10, available: 5, utilization: 50 }));
    expect(downsample(s, 10).length).toBeLessThanOrEqual(10);
  });

  it('estimates impact only with samples on both sides', () => {
    const samples: MemorySample[] = [
      { t: 1_000_000 - 60_000, capacity: 1, available: 1, utilization: 80 },
      { t: 1_000_000 + 60_000, capacity: 1, available: 1, utilization: 74 },
    ];
    const events: EngineEvent[] = [
      { id: 'a', type: 'optimize_now', t: 1_000_000, message: '' },
      { id: 'b', type: 'optimize_now', t: 9_000_000, message: '' },
      { id: 'c', type: 'tab_paused', t: 1_000_000, message: '' },
    ];
    expect(estimateImpact(events, samples)).toEqual([{ eventType: 'optimize_now', t: 1_000_000, before: 80, after: 74, delta: -6 }]);
  });
});
