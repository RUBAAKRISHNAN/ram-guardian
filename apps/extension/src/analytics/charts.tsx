import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { MemorySample } from '../types';
import { formatTime } from '../utils/format';

/** Shared chart styling tokens (match tailwind.config.js). */
export const CHART = {
  grid: 'rgba(148,163,209,0.10)',
  axis: '#6b7a9c',
  accent: '#4c8dff',
  blue: '#8b9cf7',
  warn: '#fbbf24',
  ok: '#34d399',
  tooltip: {
    background: 'rgba(14,19,36,0.95)',
    border: '1px solid rgba(148,163,209,0.18)',
    borderRadius: 10,
    fontSize: 12,
    color: '#eef2fb',
    boxShadow: '0 16px 40px -12px rgba(0,0,0,0.8)',
  },
};

export function MemoryChart({ samples, height = 220 }: { samples: MemorySample[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={samples} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
        <defs>
          <linearGradient id="memFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={CHART.accent} stopOpacity={0.25} />
            <stop offset="100%" stopColor={CHART.accent} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={CHART.grid} vertical={false} />
        <XAxis dataKey="t" tickFormatter={(t: number) => formatTime(t)} stroke={CHART.axis} fontSize={11} tickLine={false} axisLine={false} minTickGap={40} />
        <YAxis domain={[0, 100]} unit="%" stroke={CHART.axis} fontSize={11} tickLine={false} axisLine={false} />
        <Tooltip
          contentStyle={CHART.tooltip}
          labelFormatter={(t: number) => new Date(t).toLocaleString()}
          formatter={(v: number) => [`${v}%`, 'Utilization (measured)']}
        />
        <Area type="monotone" dataKey="utilization" stroke={CHART.accent} strokeWidth={2} fill="url(#memFill)" isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function ActivityBars<T extends object>({ data, xKey, height = 220 }: { data: T[]; xKey: keyof T & string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
        <CartesianGrid stroke={CHART.grid} vertical={false} />
        <XAxis dataKey={xKey} stroke={CHART.axis} fontSize={11} tickLine={false} axisLine={false} />
        <YAxis allowDecimals={false} stroke={CHART.axis} fontSize={11} tickLine={false} axisLine={false} />
        <Tooltip contentStyle={CHART.tooltip} cursor={{ fill: 'rgba(34,211,238,0.06)' }} />
        <Legend wrapperStyle={{ fontSize: 11, color: CHART.axis }} iconType="circle" iconSize={8} />
        <Bar dataKey="paused" name="Paused" fill={CHART.warn} radius={[3, 3, 0, 0]} isAnimationActive={false} />
        <Bar dataKey="resumed" name="Resumed" fill={CHART.ok} radius={[3, 3, 0, 0]} isAnimationActive={false} />
        <Bar dataKey="managed" name="Auto-managed" fill={CHART.blue} radius={[3, 3, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
